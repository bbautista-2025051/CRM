import { Prisma, type InvoiceStatus, type PayableStatus, type TaxStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { logActivity } from '../../utils/activity';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { buildPaginationMeta, skipTake } from '../../utils/pagination';

const D = (value: Prisma.Decimal | number | string | null | undefined) =>
  new Prisma.Decimal(value ?? 0);
const N = (value: Prisma.Decimal | number | string | null | undefined) => D(value).toNumber();
const round2 = (value: Prisma.Decimal) => value.toDecimalPlaces(2);

const toDate = (value?: string | null) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`) : undefined;
const endDate = (value?: string | null) =>
  value ? new Date(`${value.slice(0, 10)}T23:59:59.999Z`) : undefined;
const todayStr = () => new Date().toISOString().slice(0, 10);
const monthKey = (date: Date | string) => new Date(date).toISOString().slice(0, 7);

interface RangeInput {
  from?: string;
  to?: string;
  period?: 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom';
}

const resolveRange = (query: RangeInput) => {
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const d = today.getUTCDate();
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  let from = query.from;
  let to = query.to;
  if (!from || !to) {
    const period = query.period ?? (from || to ? 'custom' : 'year');
    if (period === 'day') {
      from ??= iso(today);
      to ??= iso(today);
    } else if (period === 'week') {
      const start = new Date(Date.UTC(y, m, d - ((today.getUTCDay() + 6) % 7)));
      const end = new Date(start.getTime() + 6 * 86400000);
      from ??= iso(start);
      to ??= iso(end);
    } else if (period === 'month') {
      from ??= iso(new Date(Date.UTC(y, m, 1)));
      to ??= iso(new Date(Date.UTC(y, m + 1, 0)));
    } else if (period === 'quarter') {
      const qStart = Math.floor(m / 3) * 3;
      from ??= iso(new Date(Date.UTC(y, qStart, 1)));
      to ??= iso(new Date(Date.UTC(y, qStart + 3, 0)));
    } else if (period === 'year') {
      from ??= iso(new Date(Date.UTC(y, 0, 1)));
      to ??= iso(new Date(Date.UTC(y, 11, 31)));
    } else {
      from ??= iso(new Date(Date.UTC(y, 0, 1)));
      to ??= query.to ?? iso(today);
    }
  }
  return {
    from,
    to,
    start: toDate(from)!,
    end: endDate(to)!,
  };
};

const effectiveInvoiceStatus = (
  status: InvoiceStatus,
  total: Prisma.Decimal,
  paid: Prisma.Decimal,
  dueDate: Date,
): InvoiceStatus => {
  if (status === 'VOID') return 'VOID';
  if (paid.gte(total)) return 'PAID';
  if (dueDate.getTime() < toDate(todayStr())!.getTime()) return 'OVERDUE';
  if (paid.gt(0)) return 'PARTIAL';
  return 'PENDING';
};

const effectivePayableStatus = (
  status: PayableStatus,
  total: Prisma.Decimal,
  paid: Prisma.Decimal,
  dueDate: Date,
): PayableStatus => effectiveInvoiceStatus(status, total, paid, dueDate) as PayableStatus;

const effectiveTaxStatus = (status: TaxStatus, dueDate: Date): TaxStatus => {
  if (status === 'VOID' || status === 'PAID') return status;
  if (dueDate.getTime() < toDate(todayStr())!.getTime()) return 'OVERDUE';
  return status;
};

const daysOverdue = (dueDate: Date | string) => {
  const due = toDate(new Date(dueDate).toISOString().slice(0, 10))!;
  const today = toDate(todayStr())!;
  return Math.max(0, Math.floor((today.getTime() - due.getTime()) / 86400000));
};

const syncInvoice = async (tx: any, invoiceId: string) => {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { payments: { select: { amount: true } } },
  });
  if (!invoice) return;
  const paid = invoice.payments.reduce(
    (sum: Prisma.Decimal, payment: { amount: Prisma.Decimal }) => sum.plus(payment.amount),
    D(0),
  );
  const next = effectiveInvoiceStatus(invoice.status, invoice.total, paid, invoice.dueDate);
  if (next !== invoice.status) {
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: next } });
  }
};

const syncPayable = async (tx: any, payableId: string) => {
  const payable = await tx.payable.findUnique({
    where: { id: payableId },
    include: { payments: { select: { amount: true } } },
  });
  if (!payable) return;
  const paid = payable.payments.reduce(
    (sum: Prisma.Decimal, payment: { amount: Prisma.Decimal }) => sum.plus(payment.amount),
    D(0),
  );
  const next = effectivePayableStatus(payable.status, payable.total, paid, payable.dueDate);
  if (next !== payable.status) {
    await tx.payable.update({ where: { id: payableId }, data: { status: next } });
  }
};

const handlePrismaError = (error: unknown, fallback: string) => {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw new ConflictError('Ya existe un registro con esos datos (posible duplicado)');
    }
    if (error.code === 'P2025') throw new NotFoundError();
  }
  throw error;
};

// ---------------------------------------------------------------------------
// Facturas
// ---------------------------------------------------------------------------

const invoiceInclude = {
  client: { select: { id: true, firstName: true, lastName: true, email: true } },
  company: { select: { id: true, name: true } },
  project: { select: { id: true, name: true } },
  sale: { select: { id: true, saleNumber: true } },
  accountingAccount: { select: { id: true, code: true, name: true, type: true } },
  payments: {
    orderBy: { date: 'desc' as const },
    select: {
      id: true,
      amount: true,
      date: true,
      method: true,
      reference: true,
      notes: true,
      createdAt: true,
    },
  },
} satisfies Prisma.InvoiceInclude;

const mapInvoice = (invoice: any) => {
  const paid = invoice.payments.reduce(
    (sum: Prisma.Decimal, payment: { amount: Prisma.Decimal }) => sum.plus(payment.amount),
    D(0),
  );
  const balance = D(invoice.total).minus(paid);
  const status = effectiveInvoiceStatus(invoice.status, invoice.total, paid, invoice.dueDate);
  return {
    ...invoice,
    quantity: N(invoice.quantity),
    unitPrice: N(invoice.unitPrice),
    subtotal: N(invoice.subtotal),
    taxRate: N(invoice.taxRate),
    tax: N(invoice.tax),
    total: N(invoice.total),
    paid: paid.toNumber(),
    balance: Math.max(0, balance.toNumber()),
    status,
    daysOverdue: status === 'OVERDUE' ? daysOverdue(invoice.dueDate) : 0,
    payments: invoice.payments.map((payment: any) => ({
      ...payment,
      amount: N(payment.amount),
    })),
  };
};

const invoiceWhere = (query: any) => {
  const where: Prisma.InvoiceWhereInput = {};
  if (query.type) where.type = query.type;
  if (query.search) {
    where.OR = [
      { number: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { client: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { client: { lastName: { contains: query.search, mode: 'insensitive' } } },
      { company: { name: { contains: query.search, mode: 'insensitive' } } },
    ];
  }
  if (query.clientId) where.clientId = query.clientId;
  if (query.projectId) where.projectId = query.projectId;
  if (query.saleId) where.saleId = query.saleId;
  if (query.from || query.to) {
    where.issueDate = {
      ...(query.from ? { gte: toDate(query.from) } : {}),
      ...(query.to ? { lte: endDate(query.to) } : {}),
    };
  }
  if (query.status === 'OVERDUE') {
    where.status = { in: ['PENDING', 'PARTIAL', 'OVERDUE'] };
    where.dueDate = { lt: toDate(todayStr()) };
  } else if (query.status) {
    where.status = query.status;
  } else {
    where.status = { not: 'VOID' };
  }
  return where;
};

export const listInvoices = async (query: any) => {
  const where = invoiceWhere(query);
  const rows = await prisma.invoice.findMany({
    where,
    include: invoiceInclude,
    orderBy: { issueDate: 'desc' },
  });
  let mapped = rows.map(mapInvoice);
  if (query.status && query.status !== 'OVERDUE') {
    mapped = mapped.filter((item) => item.status === query.status);
  }
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const start = (page - 1) * pageSize;
  return {
    data: mapped.slice(start, start + pageSize),
    meta: buildPaginationMeta(mapped.length, page, pageSize),
  };
};

export const getInvoice = async (id: string) => {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: invoiceInclude });
  if (!invoice) throw new NotFoundError('La factura no existe');
  return mapInvoice(invoice);
};

const nextInvoiceNumber = async (issueDate: Date, type: 'SALE' | 'PURCHASE' = 'SALE') => {
  const year = issueDate.getUTCFullYear();
  const prefix = type === 'PURCHASE' ? 'C' : 'F';
  const count = await prisma.invoice.count({ where: { type } });
  let candidate = count + 1;
  for (let i = 0; i < 50; i++) {
    const number = `${prefix}-${year}-${String(candidate).padStart(5, '0')}`;
    const exists = await prisma.invoice.findUnique({ where: { number }, select: { id: true } });
    if (!exists) return number;
    candidate += 1;
  }
  return `${prefix}-${year}-${Date.now()}`;
};

export const createInvoice = async (body: any, actorId: string) => {
  const issueDate = toDate(body.issueDate)!;
  const dueDate = toDate(body.dueDate)!;
  if (dueDate.getTime() < issueDate.getTime()) {
    throw new BadRequestError('La fecha de vencimiento no puede ser anterior a la emisión');
  }
  const type = body.type ?? 'SALE';
  if (body.saleId && type === 'SALE') {
    const existing = await prisma.invoice.findUnique({
      where: { saleId: body.saleId },
      select: { id: true, number: true },
    });
    if (existing) {
      throw new ConflictError(`La venta ya tiene la factura ${existing.number} asociada`);
    }
  }
  const hasLine = body.quantity !== undefined && body.unitPrice !== undefined;
  const quantity = hasLine ? round2(D(body.quantity)) : D(1);
  const unitPrice = hasLine ? round2(D(body.unitPrice)) : round2(D(body.subtotal ?? 0));
  const subtotal = hasLine ? round2(quantity.mul(unitPrice)) : round2(D(body.subtotal ?? 0));
  const taxRate = D(body.taxRate ?? 12);
  const tax = round2(subtotal.mul(taxRate).div(100));
  const total = round2(subtotal.plus(tax));
  const number = body.number?.trim() || (await nextInvoiceNumber(issueDate, type));
  try {
    const created = await prisma.invoice.create({
      data: {
        number,
        type,
        itemKind: body.itemKind ?? 'SERVICE',
        accountingAccountId: body.accountingAccountId ?? null,
        quantity,
        unitPrice,
        clientId: body.clientId ?? null,
        companyId: body.companyId ?? null,
        projectId: body.projectId ?? null,
        saleId: type === 'SALE' ? body.saleId ?? null : null,
        issueDate,
        dueDate,
        description: body.description ?? null,
        subtotal,
        taxRate,
        tax,
        total,
        notes: body.notes ?? null,
        createdById: actorId,
      },
      include: invoiceInclude,
    });
    await logActivity({
      userId: actorId,
      action: 'FINANCE_INVOICE_CREATED',
      entityType: 'Invoice',
      entityId: created.id,
      description: `Factura ${created.number} creada`,
    });
    return mapInvoice(await prisma.invoice.findUnique({ where: { id: created.id }, include: invoiceInclude }));
  } catch (error) {
    handlePrismaError(error, 'No se pudo crear la factura');
  }
};

export const updateInvoice = async (id: string, body: any, actorId: string) => {
  const current = await prisma.invoice.findUnique({ where: { id } });
  if (!current) throw new NotFoundError('La factura no existe');
  if (current.status === 'VOID') throw new BadRequestError('No se puede editar una factura anulada');
  const hasLine = body.quantity !== undefined || body.unitPrice !== undefined;
  const quantity = body.quantity !== undefined ? D(body.quantity) : D(current.quantity);
  let unitPrice = body.unitPrice !== undefined ? D(body.unitPrice) : D(current.unitPrice);
  let subtotal: Prisma.Decimal;
  if (hasLine) {
    subtotal = round2(quantity.mul(unitPrice));
  } else if (body.subtotal !== undefined) {
    subtotal = round2(D(body.subtotal));
    unitPrice = quantity.gt(0) ? round2(subtotal.div(quantity)) : subtotal;
  } else {
    subtotal = round2(quantity.mul(unitPrice));
  }
  const taxRate = body.taxRate !== undefined ? D(body.taxRate) : D(current.taxRate);
  const tax = round2(subtotal.mul(taxRate).div(100));
  const total = round2(subtotal.plus(tax));
  const paid = await prisma.invoicePayment.aggregate({
    where: { invoiceId: id },
    _sum: { amount: true },
  });
  if (D(paid._sum.amount ?? 0).gt(total)) {
    throw new BadRequestError('El total no puede ser menor a lo ya pagado');
  }
  const issueDate = body.issueDate ? toDate(body.issueDate)! : current.issueDate;
  const dueDate = body.dueDate ? toDate(body.dueDate)! : current.dueDate;
  if (dueDate.getTime() < issueDate.getTime()) {
    throw new BadRequestError('La fecha de vencimiento no puede ser anterior a la emisión');
  }
  const nextStatus = effectiveInvoiceStatus(
    current.status,
    total,
    D(paid._sum.amount ?? 0),
    dueDate,
  );
  try {
    await prisma.invoice.update({
      where: { id },
      data: {
        ...(body.number !== undefined ? { number: body.number?.trim() || current.number } : {}),
        ...(body.type !== undefined
          ? { type: body.type, ...(body.type === 'PURCHASE' ? { saleId: null } : {}) }
          : {}),
        ...(body.itemKind !== undefined ? { itemKind: body.itemKind } : {}),
        ...(body.accountingAccountId !== undefined
          ? { accountingAccountId: body.accountingAccountId }
          : {}),
        quantity,
        unitPrice,
        ...(body.clientId !== undefined ? { clientId: body.clientId } : {}),
        ...(body.companyId !== undefined ? { companyId: body.companyId } : {}),
        ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
        ...(body.saleId !== undefined && (body.type ?? current.type) === 'SALE'
          ? { saleId: body.saleId }
          : {}),
        issueDate,
        dueDate,
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        subtotal,
        taxRate,
        tax,
        total,
        status: nextStatus,
      },
    });
    await logActivity({
      userId: actorId,
      action: 'FINANCE_INVOICE_UPDATED',
      entityType: 'Invoice',
      entityId: id,
      description: `Factura ${current.number} actualizada`,
    });
    return getInvoice(id);
  } catch (error) {
    handlePrismaError(error, 'No se pudo actualizar la factura');
  }
};

export const voidInvoice = async (id: string, actorId: string) => {
  const invoice = await prisma.invoice.findUnique({ where: { id } });
  if (!invoice) throw new NotFoundError('La factura no existe');
  if (invoice.status === 'VOID') return getInvoice(id);
  await prisma.invoice.update({ where: { id }, data: { status: 'VOID' } });
  await logActivity({
    userId: actorId,
    action: 'FINANCE_INVOICE_VOIDED',
    entityType: 'Invoice',
    entityId: id,
    description: `Factura ${invoice.number} anulada`,
  });
  return getInvoice(id);
};

export const addInvoicePayment = async (invoiceId: string, body: any, actorId: string) => {
  const created = await prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: { select: { amount: true } } },
    });
    if (!invoice) throw new NotFoundError('La factura no existe');
    if (invoice.status === 'VOID') throw new BadRequestError('No se puede abonar a una factura anulada');
    const paid = invoice.payments.reduce(
      (sum, payment) => sum.plus(payment.amount),
      D(0),
    );
    const balance = D(invoice.total).minus(paid);
    const amount = round2(D(body.amount));
    if (amount.gt(balance)) {
      throw new BadRequestError(
        `El pago (Q ${amount.toFixed(2)}) supera el saldo pendiente (Q ${balance.toFixed(2)})`,
      );
    }
    const payment = await tx.invoicePayment.create({
      data: {
        invoiceId,
        amount,
        date: toDate(body.date)!,
        method: body.method ?? null,
        reference: body.reference ?? null,
        notes: body.notes ?? null,
        createdById: actorId,
      },
    });
    await syncInvoice(tx, invoiceId);
    return payment;
  });
  await logActivity({
    userId: actorId,
    action: 'FINANCE_INVOICE_PAYMENT',
    entityType: 'Invoice',
    entityId: invoiceId,
    description: `Pago registrado en factura`,
  });
  return { payment: { ...created, amount: N(created.amount) }, invoice: await getInvoice(invoiceId) };
};

// ---------------------------------------------------------------------------
// Cuentas por cobrar
// ---------------------------------------------------------------------------

export const listReceivables = async (query: any) => {
  const where: Prisma.InvoiceWhereInput = { status: { not: 'VOID' }, type: 'SALE' };
  if (query.clientId) where.clientId = query.clientId;
  if (query.projectId) where.projectId = query.projectId;
  if (query.search) {
    where.OR = [
      { number: { contains: query.search, mode: 'insensitive' } },
      { client: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { client: { lastName: { contains: query.search, mode: 'insensitive' } } },
      { company: { name: { contains: query.search, mode: 'insensitive' } } },
    ];
  }
  if (query.from || query.to) {
    where.dueDate = {
      ...(query.from ? { gte: toDate(query.from) } : {}),
      ...(query.to ? { lte: endDate(query.to) } : {}),
    };
  }
  const rows = await prisma.invoice.findMany({
    where,
    include: invoiceInclude,
    orderBy: { dueDate: 'asc' },
  });
  const mapped = rows.map(mapInvoice).filter((item) => item.balance > 0.001);
  const totalPending = mapped.reduce((sum, item) => sum + item.balance, 0);
  const totalOverdue = mapped
    .filter((item) => item.status === 'OVERDUE')
    .reduce((sum, item) => sum + item.balance, 0);
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const start = (page - 1) * pageSize;
  return {
    data: mapped.slice(start, start + pageSize),
    meta: buildPaginationMeta(mapped.length, page, pageSize),
    summary: {
      totalPending: round2(D(totalPending)).toNumber(),
      totalOverdue: round2(D(totalOverdue)).toNumber(),
      count: mapped.length,
    },
  };
};

// ---------------------------------------------------------------------------
// Cuentas por pagar
// ---------------------------------------------------------------------------

const payableInclude = {
  payments: {
    orderBy: { date: 'desc' as const },
    select: {
      id: true,
      amount: true,
      date: true,
      method: true,
      reference: true,
      notes: true,
      createdAt: true,
    },
  },
} satisfies Prisma.PayableInclude;

const mapPayable = (payable: any) => {
  const paid = payable.payments.reduce(
    (sum: Prisma.Decimal, payment: { amount: Prisma.Decimal }) => sum.plus(payment.amount),
    D(0),
  );
  const balance = D(payable.total).minus(paid);
  const status = effectivePayableStatus(payable.status, payable.total, paid, payable.dueDate);
  return {
    ...payable,
    total: N(payable.total),
    paid: paid.toNumber(),
    balance: Math.max(0, balance.toNumber()),
    status,
    daysOverdue: status === 'OVERDUE' ? daysOverdue(payable.dueDate) : 0,
    payments: payable.payments.map((payment: any) => ({
      ...payment,
      amount: N(payment.amount),
    })),
  };
};

const payableWhere = (query: any) => {
  const where: Prisma.PayableWhereInput = {};
  if (query.search) {
    where.OR = [
      { supplier: { contains: query.search, mode: 'insensitive' } },
      { concept: { contains: query.search, mode: 'insensitive' } },
      { category: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.category) where.category = query.category;
  if (query.from || query.to) {
    where.registeredAt = {
      ...(query.from ? { gte: toDate(query.from) } : {}),
      ...(query.to ? { lte: endDate(query.to) } : {}),
    };
  }
  if (query.status === 'OVERDUE') {
    where.status = { in: ['PENDING', 'PARTIAL', 'OVERDUE'] };
    where.dueDate = { lt: toDate(todayStr()) };
  } else if (query.status) {
    where.status = query.status;
  } else {
    where.status = { not: 'VOID' };
  }
  return where;
};

export const listPayables = async (query: any) => {
  const { skip, take } = skipTake(query.page, query.pageSize);
  const where = payableWhere(query);
  const [rows, total, allOpen] = await Promise.all([
    prisma.payable.findMany({
      where,
      include: payableInclude,
      orderBy: { dueDate: 'asc' },
      skip,
      take,
    }),
    prisma.payable.count({ where }),
    prisma.payable.findMany({
      where: { status: { not: 'VOID' } },
      include: payableInclude,
    }),
  ]);
  const open = allOpen.map(mapPayable).filter((item) => item.balance > 0.001);
  return {
    data: rows.map(mapPayable),
    meta: buildPaginationMeta(total, query.page, query.pageSize),
    summary: {
      totalPending: round2(D(open.reduce((sum, item) => sum + item.balance, 0))).toNumber(),
      totalOverdue: round2(
        D(open.filter((item) => item.status === 'OVERDUE').reduce((sum, item) => sum + item.balance, 0)),
      ).toNumber(),
      count: open.length,
    },
  };
};

export const getPayable = async (id: string) => {
  const payable = await prisma.payable.findUnique({ where: { id }, include: payableInclude });
  if (!payable) throw new NotFoundError('La cuenta por pagar no existe');
  return mapPayable(payable);
};

export const createPayable = async (body: any, actorId: string) => {
  const dueDate = toDate(body.dueDate)!;
  const registeredAt = body.registeredAt ? toDate(body.registeredAt)! : toDate(todayStr())!;
  try {
    const created = await prisma.payable.create({
      data: {
        supplier: body.supplier,
        concept: body.concept,
        category: body.category,
        description: body.description ?? null,
        registeredAt,
        dueDate,
        total: round2(D(body.total)),
        status: dueDate.getTime() < toDate(todayStr())!.getTime() ? 'OVERDUE' : 'PENDING',
        createdById: actorId,
      },
      include: payableInclude,
    });
    await logActivity({
      userId: actorId,
      action: 'FINANCE_PAYABLE_CREATED',
      entityType: 'Payable',
      entityId: created.id,
      description: `Cuenta por pagar a ${created.supplier} registrada`,
    });
    return mapPayable(created);
  } catch (error) {
    handlePrismaError(error, 'No se pudo crear la cuenta por pagar');
  }
};

export const updatePayable = async (id: string, body: any) => {
  const current = await prisma.payable.findUnique({
    where: { id },
    include: { payments: { select: { amount: true } } },
  });
  if (!current) throw new NotFoundError('La cuenta por pagar no existe');
  if (current.status === 'VOID') throw new BadRequestError('El registro está anulado');
  const total = body.total !== undefined ? round2(D(body.total)) : D(current.total);
  const paid = current.payments.reduce((sum, payment) => sum.plus(payment.amount), D(0));
  if (paid.gt(total)) throw new BadRequestError('El total no puede ser menor a lo ya pagado');
  const dueDate = body.dueDate ? toDate(body.dueDate)! : current.dueDate;
  const status = effectivePayableStatus(current.status, total, paid, dueDate);
  await prisma.payable.update({
    where: { id },
    data: {
      ...(body.supplier !== undefined ? { supplier: body.supplier } : {}),
      ...(body.concept !== undefined ? { concept: body.concept } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.registeredAt !== undefined ? { registeredAt: toDate(body.registeredAt)! } : {}),
      dueDate,
      total,
      status,
    },
  });
  return getPayable(id);
};

export const voidPayable = async (id: string, actorId: string) => {
  const payable = await prisma.payable.findUnique({ where: { id } });
  if (!payable) throw new NotFoundError('La cuenta por pagar no existe');
  await prisma.payable.update({ where: { id }, data: { status: 'VOID' } });
  await logActivity({
    userId: actorId,
    action: 'FINANCE_PAYABLE_VOIDED',
    entityType: 'Payable',
    entityId: id,
    description: `Cuenta por pagar de ${payable.supplier} anulada`,
  });
  return getPayable(id);
};

export const addPayablePayment = async (payableId: string, body: any, actorId: string) => {
  const created = await prisma.$transaction(async (tx) => {
    const payable = await tx.payable.findUnique({
      where: { id: payableId },
      include: { payments: { select: { amount: true } } },
    });
    if (!payable) throw new NotFoundError('La cuenta por pagar no existe');
    if (payable.status === 'VOID') throw new BadRequestError('No se puede abonar a un registro anulado');
    const paid = payable.payments.reduce((sum, payment) => sum.plus(payment.amount), D(0));
    const balance = D(payable.total).minus(paid);
    const amount = round2(D(body.amount));
    if (amount.gt(balance)) {
      throw new BadRequestError(
        `El pago (Q ${amount.toFixed(2)}) supera el saldo pendiente (Q ${balance.toFixed(2)})`,
      );
    }
    const payment = await tx.payablePayment.create({
      data: {
        payableId,
        amount,
        date: toDate(body.date)!,
        method: body.method ?? null,
        reference: body.reference ?? null,
        notes: body.notes ?? null,
        createdById: actorId,
      },
    });
    await syncPayable(tx, payableId);
    return payment;
  });
  await logActivity({
    userId: actorId,
    action: 'FINANCE_PAYABLE_PAYMENT',
    entityType: 'Payable',
    entityId: payableId,
    description: `Pago registrado en cuenta por pagar`,
  });
  return { payment: { ...created, amount: N(created.amount) }, payable: await getPayable(payableId) };
};

// ---------------------------------------------------------------------------
// Costos de proyectos y finanzas por proyecto
// ---------------------------------------------------------------------------

export const addProjectCost = async (projectId: string, body: any, actorId: string) => {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw new NotFoundError('El proyecto no existe');
  const cost = await prisma.projectCost.create({
    data: {
      projectId,
      description: body.description,
      category: body.category,
      date: toDate(body.date)!,
      amount: round2(D(body.amount)),
      notes: body.notes ?? null,
      createdById: actorId,
    },
  });
  return { ...cost, amount: N(cost.amount) };
};

export const updateProjectCost = async (id: string, body: any) => {
  const current = await prisma.projectCost.findUnique({ where: { id } });
  if (!current) throw new NotFoundError('El costo no existe');
  const updated = await prisma.projectCost.update({
    where: { id },
    data: {
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.date !== undefined ? { date: toDate(body.date)! } : {}),
      ...(body.amount !== undefined ? { amount: round2(D(body.amount)) } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
    },
  });
  return { ...updated, amount: N(updated.amount) };
};

export const deleteProjectCost = async (id: string) => {
  const current = await prisma.projectCost.findUnique({ where: { id } });
  if (!current) throw new NotFoundError('El costo no existe');
  await prisma.projectCost.delete({ where: { id } });
};

const projectFinanceMetrics = async (query: RangeInput) => {
  const range = resolveRange(query);
  const projects = await prisma.project.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      company: { select: { id: true, name: true } },
      opportunity: { select: { client: { select: { id: true, firstName: true, lastName: true } } } },
      sales: { select: { id: true, amount: true, status: true } },
      invoices: {
        where: {
          type: 'SALE',
          status: { not: 'VOID' },
          issueDate: { gte: range.start, lte: range.end },
        },
        include: { payments: { where: { date: { gte: range.start, lte: range.end } } } },
      },
      costs: { where: { date: { gte: range.start, lte: range.end } } },
      expenses: { where: { date: { gte: range.start, lte: range.end } } },
    },
  });

  return projects.map((project) => {
    const contracted =
      project.amount !== null && project.amount !== undefined
        ? N(project.amount)
        : project.sales.reduce((sum, sale) => sum + N(sale.amount), 0);
    const invoiced = project.invoices.reduce((sum, inv) => sum + N(inv.total), 0);
    const collected = project.invoices.reduce(
      (sum, inv) =>
        sum +
        inv.payments.reduce((pSum, payment) => pSum + N(payment.amount), 0),
      0,
    );
    const pending = project.invoices.reduce((sum, inv) => {
      const paid = inv.payments.reduce((pSum, payment) => pSum + N(payment.amount), 0);
      return sum + Math.max(0, N(inv.total) - paid);
    }, 0);
    const directCosts = project.costs.reduce((sum, cost) => sum + N(cost.amount), 0);
    const expenses = project.expenses.reduce((sum, expense) => sum + N(expense.amount), 0);
    const grossProfit = invoiced - directCosts;
    const netProfit = grossProfit - expenses;
    const margin = invoiced > 0 ? (grossProfit / invoiced) * 100 : 0;
    return {
      id: project.id,
      name: project.name,
      status: project.status,
      company: project.company,
      client: project.opportunity?.client ?? null,
      managerId: project.managerId,
      amount: contracted,
      contracted,
      invoiced,
      collected,
      pending,
      directCosts,
      expenses,
      grossProfit,
      netProfit,
      margin,
      invoiceCount: project.invoices.length,
      costCount: project.costs.length,
    };
  });
};

const filterActiveProjects = <
  T extends { contracted: number; invoiced: number; directCosts: number; expenses: number; invoiceCount: number },
>(
  rows: T[],
) =>
  rows.filter(
    (row) =>
      row.contracted > 0 ||
      row.invoiced > 0 ||
      row.directCosts > 0 ||
      row.expenses > 0 ||
      row.invoiceCount > 0,
  );

export const listProjectsFinance = async (query: RangeInput) => {
  const range = resolveRange(query);
  const data = filterActiveProjects(await projectFinanceMetrics(query));
  const totals = data.reduce(
    (acc, item) => ({
      contracted: acc.contracted + item.contracted,
      invoiced: acc.invoiced + item.invoiced,
      collected: acc.collected + item.collected,
      pending: acc.pending + item.pending,
      directCosts: acc.directCosts + item.directCosts,
      expenses: acc.expenses + item.expenses,
      grossProfit: acc.grossProfit + item.grossProfit,
      netProfit: acc.netProfit + item.netProfit,
    }),
    {
      contracted: 0,
      invoiced: 0,
      collected: 0,
      pending: 0,
      directCosts: 0,
      expenses: 0,
      grossProfit: 0,
      netProfit: 0,
    },
  );
  return {
    data,
    summary: {
      ...totals,
      margin: totals.invoiced > 0 ? (totals.grossProfit / totals.invoiced) * 100 : 0,
    },
    range: { from: range.from, to: range.to },
  };
};

export const getProjectFinance = async (projectId: string, query: RangeInput) => {
  const range = resolveRange(query);
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      company: { select: { id: true, name: true } },
      opportunity: { select: { client: { select: { id: true, firstName: true, lastName: true, email: true } } } },
      sales: { select: { id: true, saleNumber: true, amount: true, status: true } },
    },
  });
  if (!project) throw new NotFoundError('El proyecto no existe');
  const metrics = (await projectFinanceMetrics(query)).find((item) => item.id === projectId)!;
  const [invoices, costs, expenses] = await Promise.all([
    prisma.invoice.findMany({
      where: {
        projectId,
        type: 'SALE',
        status: { not: 'VOID' },
        issueDate: { gte: range.start, lte: range.end },
      },
      include: invoiceInclude,
      orderBy: { issueDate: 'desc' },
    }),
    prisma.projectCost.findMany({
      where: { projectId, date: { gte: range.start, lte: range.end } },
      orderBy: { date: 'desc' },
    }),
    prisma.expense.findMany({
      where: { projectId, date: { gte: range.start, lte: range.end } },
      orderBy: { date: 'desc' },
    }),
  ]);
  return {
    project: {
      id: project.id,
      name: project.name,
      status: project.status,
      company: project.company,
      client: project.opportunity?.client ?? null,
      sales: project.sales.map((sale) => ({ ...sale, amount: N(sale.amount) })),
    },
    metrics,
    invoices: invoices.map(mapInvoice),
    costs: costs.map((cost) => ({ ...cost, amount: N(cost.amount) })),
    expenses: expenses.map((expense) => ({ ...expense, amount: N(expense.amount) })),
    range: { from: range.from, to: range.to },
  };
};

export const getPartyFinance = async (query: { clientId?: string; companyId?: string }) => {
  const invoiceWhere: Prisma.InvoiceWhereInput = {
    type: 'SALE',
    status: { not: 'VOID' },
    ...(query.clientId ? { clientId: query.clientId } : {}),
    ...(query.companyId ? { companyId: query.companyId } : {}),
  };
  const invoices = await prisma.invoice.findMany({
    where: invoiceWhere,
    include: { payments: true },
  });
  let invoiced = 0;
  let collected = 0;
  let pending = 0;
  for (const invoice of invoices) {
    const total = N(invoice.total);
    const paid = invoice.payments.reduce((sum, payment) => sum + N(payment.amount), 0);
    invoiced += total;
    collected += paid;
    pending += Math.max(0, total - paid);
  }
  const projects = await prisma.project.findMany({
    where: query.clientId
      ? { opportunity: { clientId: query.clientId } }
      : { companyId: query.companyId },
    select: { id: true, amount: true },
  });
  const contracted = projects.reduce((sum, project) => sum + N(project.amount), 0);
  return {
    contracted,
    invoiced,
    collected,
    pending,
    invoiceCount: invoices.length,
    projectCount: projects.length,
  };
};

// ---------------------------------------------------------------------------
// Gastos operativos y administrativos
// ---------------------------------------------------------------------------

const expenseWhere = (query: any) => {
  const where: Prisma.ExpenseWhereInput = {};
  if (query.kind) where.kind = query.kind;
  if (query.category) where.category = query.category;
  if (query.projectId) where.projectId = query.projectId;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { supplier: { contains: query.search, mode: 'insensitive' } },
      { category: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.from || query.to) {
    where.date = {
      ...(query.from ? { gte: toDate(query.from) } : {}),
      ...(query.to ? { lte: endDate(query.to) } : {}),
    };
  }
  return where;
};

const mapExpense = (expense: any) => ({
  ...expense,
  quantity: N(expense.quantity),
  unitPrice: N(expense.unitPrice),
  taxRate: N(expense.taxRate),
  tax: N(expense.tax),
  amount: N(expense.amount),
});

export const listExpenses = async (query: any) => {
  const { skip, take } = skipTake(query.page, query.pageSize);
  const where = expenseWhere(query);
  const [rows, total, aggregate] = await Promise.all([
    prisma.expense.findMany({
      where,
      include: {
        project: { select: { id: true, name: true } },
        accountingAccount: { select: { id: true, code: true, name: true, type: true } },
      },
      orderBy: { date: 'desc' },
      skip,
      take,
    }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
  ]);
  return {
    data: rows.map(mapExpense),
    meta: buildPaginationMeta(total, query.page, query.pageSize),
    summary: { total: N(aggregate._sum.amount ?? 0) },
  };
};

export const createExpense = async (body: any, actorId: string) => {
  if (body.projectId) {
    const project = await prisma.project.findUnique({
      where: { id: body.projectId },
      select: { id: true },
    });
    if (!project) throw new NotFoundError('El proyecto no existe');
  }
  const hasLine = body.quantity !== undefined && body.unitPrice !== undefined;
  const quantity = hasLine ? round2(D(body.quantity)) : D(1);
  const unitPrice = hasLine ? round2(D(body.unitPrice)) : round2(D(body.amount ?? 0));
  const taxRate = D(body.taxRate ?? 0);
  const tax = round2(quantity.mul(unitPrice).mul(taxRate).div(100));
  const amount = hasLine ? round2(quantity.mul(unitPrice).plus(tax)) : round2(D(body.amount ?? 0));
  const created = await prisma.expense.create({
    data: {
      kind: body.kind,
      name: body.name,
      category: body.category,
      description: body.description ?? null,
      supplier: body.supplier ?? null,
      date: toDate(body.date)!,
      itemKind: body.itemKind ?? 'SERVICE',
      accountingAccountId: body.accountingAccountId ?? null,
      quantity,
      unitPrice,
      taxRate,
      tax,
      amount,
      frequency: body.frequency ?? null,
      projectId: body.projectId ?? null,
      createdById: actorId,
    },
  });
  return mapExpense(created);
};

export const updateExpense = async (id: string, body: any) => {
  const current = await prisma.expense.findUnique({ where: { id } });
  if (!current) throw new NotFoundError('El gasto no existe');
  const hasLine = body.quantity !== undefined || body.unitPrice !== undefined;
  const quantity = body.quantity !== undefined ? D(body.quantity) : D(current.quantity);
  let unitPrice = body.unitPrice !== undefined ? D(body.unitPrice) : D(current.unitPrice);
  const taxRate = body.taxRate !== undefined ? D(body.taxRate) : D(current.taxRate);
  let amount = D(current.amount);
  let tax = D(current.tax);
  if (hasLine) {
    tax = round2(quantity.mul(unitPrice).mul(taxRate).div(100));
    amount = round2(quantity.mul(unitPrice).plus(tax));
  } else if (body.amount !== undefined) {
    amount = round2(D(body.amount));
    unitPrice = quantity.gt(0) ? round2(amount.div(quantity)) : amount;
  }
  const updated = await prisma.expense.update({
    where: { id },
    data: {
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.supplier !== undefined ? { supplier: body.supplier } : {}),
      ...(body.date !== undefined ? { date: toDate(body.date)! } : {}),
      ...(body.itemKind !== undefined ? { itemKind: body.itemKind } : {}),
      ...(body.accountingAccountId !== undefined
        ? { accountingAccountId: body.accountingAccountId }
        : {}),
      quantity,
      unitPrice,
      taxRate,
      tax,
      amount,
      ...(body.frequency !== undefined ? { frequency: body.frequency } : {}),
      ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
    },
  });
  return mapExpense(updated);
};

export const deleteExpense = async (id: string) => {
  const current = await prisma.expense.findUnique({ where: { id } });
  if (!current) throw new NotFoundError('El gasto no existe');
  await prisma.expense.delete({ where: { id } });
};

// ---------------------------------------------------------------------------
// Impuestos
// ---------------------------------------------------------------------------

const taxWhere = (query: any) => {
  const where: Prisma.TaxRecordWhereInput = {};
  if (query.type) where.type = query.type;
  if (query.search) {
    where.OR = [
      { period: { contains: query.search, mode: 'insensitive' } },
      { notes: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.status === 'OVERDUE') {
    where.status = { in: ['PENDING', 'OVERDUE'] };
    where.dueDate = { lt: toDate(todayStr()) };
  } else if (query.status) {
    where.status = query.status;
  } else {
    where.status = { not: 'VOID' };
  }
  if (query.from || query.to) {
    where.dueDate = {
      ...(query.from ? { gte: toDate(query.from) } : {}),
      ...(query.to ? { lte: endDate(query.to) } : {}),
    };
  }
  return where;
};

const mapTax = (tax: any) => ({
  ...tax,
  taxableBase: N(tax.taxableBase),
  rate: tax.rate === null ? null : N(tax.rate),
  amount: N(tax.amount),
  status: effectiveTaxStatus(tax.status, tax.dueDate),
});

export const listTaxes = async (query: any) => {
  const { skip, take } = skipTake(query.page, query.pageSize);
  const where = taxWhere(query);
  const [rows, total, all] = await Promise.all([
    prisma.taxRecord.findMany({ where, orderBy: { dueDate: 'desc' }, skip, take }),
    prisma.taxRecord.count({ where }),
    prisma.taxRecord.findMany({ where: { status: { not: 'VOID' } } }),
  ]);
  const mappedAll = all.map(mapTax);
  return {
    data: rows.map(mapTax),
    meta: buildPaginationMeta(total, query.page, query.pageSize),
    summary: {
      pending: mappedAll
        .filter((item) => item.status !== 'PAID')
        .reduce((sum, item) => sum + item.amount, 0),
      overdue: mappedAll
        .filter((item) => item.status === 'OVERDUE')
        .reduce((sum, item) => sum + item.amount, 0),
      paid: mappedAll
        .filter((item) => item.status === 'PAID')
        .reduce((sum, item) => sum + item.amount, 0),
    },
  };
};

export const createTax = async (body: any, actorId: string) => {
  const status: TaxStatus =
    body.status ?? (toDate(body.dueDate)!.getTime() < toDate(todayStr())!.getTime() ? 'OVERDUE' : 'PENDING');
  const created = await prisma.taxRecord.create({
    data: {
      type: body.type,
      period: body.period,
      taxableBase: round2(D(body.taxableBase)),
      rate: body.rate !== undefined ? D(body.rate) : null,
      amount: round2(D(body.amount)),
      dueDate: toDate(body.dueDate)!,
      status,
      paidDate: body.paidDate ? toDate(body.paidDate) : status === 'PAID' ? toDate(todayStr()) : null,
      notes: body.notes ?? null,
      createdById: actorId,
    },
  });
  return mapTax(created);
};

export const updateTax = async (id: string, body: any) => {
  const current = await prisma.taxRecord.findUnique({ where: { id } });
  if (!current) throw new NotFoundError('El registro de impuesto no existe');
  const dueDate = body.dueDate ? toDate(body.dueDate)! : current.dueDate;
  const status: TaxStatus = body.status ?? current.status;
  const updated = await prisma.taxRecord.update({
    where: { id },
    data: {
      ...(body.type !== undefined ? { type: body.type } : {}),
      ...(body.period !== undefined ? { period: body.period } : {}),
      ...(body.taxableBase !== undefined ? { taxableBase: round2(D(body.taxableBase)) } : {}),
      ...(body.rate !== undefined ? { rate: body.rate === null ? null : D(body.rate) } : {}),
      ...(body.amount !== undefined ? { amount: round2(D(body.amount)) } : {}),
      dueDate,
      status,
      ...(body.paidDate !== undefined
        ? { paidDate: body.paidDate ? toDate(body.paidDate) : null }
        : status === 'PAID' && !current.paidDate
          ? { paidDate: toDate(todayStr()) }
          : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
    },
  });
  return mapTax(updated);
};

export const deleteTax = async (id: string) => {
  const current = await prisma.taxRecord.findUnique({ where: { id } });
  if (!current) throw new NotFoundError('El registro de impuesto no existe');
  await prisma.taxRecord.delete({ where: { id } });
};

// ---------------------------------------------------------------------------
// Dashboard y rentabilidad
// ---------------------------------------------------------------------------

const buildMonthlySeries = (
  range: { start: Date; end: Date },
  invoices: any[],
  payments: any[],
  costs: any[],
  expenses: any[],
  taxes: any[],
) => {
  const months: string[] = [];
  const cursor = new Date(Date.UTC(range.start.getUTCFullYear(), range.start.getUTCMonth(), 1));
  const endCursor = new Date(Date.UTC(range.end.getUTCFullYear(), range.end.getUTCMonth(), 1));
  while (cursor <= endCursor && months.length < 36) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const map = new Map(
    months.map((month) => [
      month,
      {
        month,
        facturado: 0,
        cobrado: 0,
        costos: 0,
        gastosOperativos: 0,
        gastosAdministrativos: 0,
        impuestos: 0,
        ingresos: 0,
        utilidad: 0,
        margen: 0,
      },
    ]),
  );
  const add = (date: Date | string, field: string, value: number) => {
    const entry = map.get(monthKey(date));
    if (entry) (entry as any)[field] += value;
  };
  for (const invoice of invoices) add(invoice.issueDate, 'facturado', N(invoice.total));
  for (const payment of payments) add(payment.date, 'cobrado', N(payment.amount));
  for (const cost of costs) add(cost.date, 'costos', N(cost.amount));
  for (const expense of expenses) {
    add(
      expense.date,
      expense.kind === 'OPERATIONAL' ? 'gastosOperativos' : 'gastosAdministrativos',
      N(expense.amount),
    );
  }
  for (const tax of taxes) add(tax.dueDate, 'impuestos', N(tax.amount));
  return months.map((month) => {
    const entry = map.get(month)!;
    entry.ingresos = entry.facturado;
    entry.utilidad =
      entry.facturado -
      entry.costos -
      entry.gastosOperativos -
      entry.gastosAdministrativos -
      entry.impuestos;
    entry.margen = entry.facturado > 0 ? (entry.utilidad / entry.facturado) * 100 : 0;
    return {
      ...entry,
      facturado: round2(D(entry.facturado)).toNumber(),
      cobrado: round2(D(entry.cobrado)).toNumber(),
      costos: round2(D(entry.costos)).toNumber(),
      gastosOperativos: round2(D(entry.gastosOperativos)).toNumber(),
      gastosAdministrativos: round2(D(entry.gastosAdministrativos)).toNumber(),
      impuestos: round2(D(entry.impuestos)).toNumber(),
      ingresos: round2(D(entry.ingresos)).toNumber(),
      utilidad: round2(D(entry.utilidad)).toNumber(),
      margen: round2(D(entry.margen)).toNumber(),
    };
  });
};

export const getFinanceDashboard = async (query: RangeInput) => {
  const range = resolveRange(query);
  const today = toDate(todayStr())!;

  const [invoices, payments, costs, expenses, taxes, openInvoices, openPayables] =
    await Promise.all([
      prisma.invoice.findMany({
        where: {
          type: 'SALE',
          status: { not: 'VOID' },
          issueDate: { gte: range.start, lte: range.end },
        },
      }),
      prisma.invoicePayment.findMany({
        where: {
          date: { gte: range.start, lte: range.end },
          invoice: { status: { not: 'VOID' }, type: 'SALE' },
        },
      }),
      prisma.projectCost.findMany({
        where: { date: { gte: range.start, lte: range.end } },
      }),
      prisma.expense.findMany({
        where: { date: { gte: range.start, lte: range.end } },
      }),
      prisma.taxRecord.findMany({
        where: {
          status: { not: 'VOID' },
          dueDate: { gte: range.start, lte: range.end },
        },
      }),
      prisma.invoice.findMany({
        where: { type: 'SALE', status: { not: 'VOID' } },
        include: { payments: { select: { amount: true } } },
      }),
      prisma.payable.findMany({
        where: { status: { not: 'VOID' } },
        include: { payments: { select: { amount: true } } },
      }),
    ]);

  const totalInvoiced = invoices.reduce((sum, invoice) => sum + N(invoice.total), 0);
  const totalCollected = payments.reduce((sum, payment) => sum + N(payment.amount), 0);
  const receivables = openInvoices.reduce((sum, invoice) => {
    const paid = invoice.payments.reduce((pSum, payment) => pSum + N(payment.amount), 0);
    return sum + Math.max(0, N(invoice.total) - paid);
  }, 0);
  const overdueInvoices = openInvoices.filter((invoice) => {
    const paid = invoice.payments.reduce((pSum, payment) => pSum + N(payment.amount), 0);
    return N(invoice.total) - paid > 0.001 && invoice.dueDate.getTime() < today.getTime();
  });
  const payables = openPayables.reduce((sum, payable) => {
    const paid = payable.payments.reduce((pSum, payment) => pSum + N(payment.amount), 0);
    return sum + Math.max(0, N(payable.total) - paid);
  }, 0);
  const overduePayables = openPayables.filter((payable) => {
    const paid = payable.payments.reduce((pSum, payment) => pSum + N(payment.amount), 0);
    return N(payable.total) - paid > 0.001 && payable.dueDate.getTime() < today.getTime();
  });
  const projectCosts = costs.reduce((sum, cost) => sum + N(cost.amount), 0);
  const operationalExpenses = expenses
    .filter((expense) => expense.kind === 'OPERATIONAL')
    .reduce((sum, expense) => sum + N(expense.amount), 0);
  const administrativeExpenses = expenses
    .filter((expense) => expense.kind === 'ADMINISTRATIVE')
    .reduce((sum, expense) => sum + N(expense.amount), 0);
  const taxesPeriod = taxes.reduce((sum, tax) => sum + N(tax.amount), 0);
  const pendingTaxes = await prisma.taxRecord.findMany({
    where: { status: { in: ['PENDING', 'OVERDUE'] }, dueDate: { lte: range.end } },
  });
  const taxesPending = pendingTaxes.reduce((sum, tax) => sum + N(tax.amount), 0);
  const recognizedRevenue = totalInvoiced;
  const netProfit =
    recognizedRevenue -
    projectCosts -
    operationalExpenses -
    administrativeExpenses -
    taxesPeriod;
  const margin = recognizedRevenue > 0 ? (netProfit / recognizedRevenue) * 100 : 0;
  const monthly = buildMonthlySeries(
    range,
    invoices,
    payments,
    costs,
    expenses,
    taxes,
  );
  const distributionMap = new Map<string, number>();
  for (const cost of costs) {
    distributionMap.set(cost.category, (distributionMap.get(cost.category) ?? 0) + N(cost.amount));
  }
  for (const expense of expenses) {
    distributionMap.set(expense.category, (distributionMap.get(expense.category) ?? 0) + N(expense.amount));
  }
  const distribution = Array.from(distributionMap.entries()).map(([name, value]) => ({
    name,
    value: round2(D(value)).toNumber(),
  }));
  const round = (value: number) => round2(D(value)).toNumber();
  return {
    range: { from: range.from, to: range.to },
    cards: {
      totalFacturado: round(totalInvoiced),
      totalCobrado: round(totalCollected),
      cuentasPorCobrar: round(receivables),
      cuentasPorPagar: round(payables),
      costosProyectos: round(projectCosts),
      gastosOperativos: round(operationalExpenses),
      gastosAdministrativos: round(administrativeExpenses),
      impuestosEstimados: round(taxesPeriod),
      impuestosPendientes: round(taxesPending),
      utilidadNeta: round(netProfit),
      margenRentabilidad: round(margin),
      ingresosReconocidos: round(recognizedRevenue),
      facturasVencidas: overdueInvoices.length,
      cuentasPorPagarVencidas: overduePayables.length,
    },
    charts: {
      monthly,
      incomeVsExpenses: monthly.map((item) => ({
        month: item.month,
        ingresos: item.facturado,
        gastos: item.costos + item.gastosOperativos + item.gastosAdministrativos + item.impuestos,
      })),
      incomeVsProfit: monthly.map((item) => ({
        month: item.month,
        ingresos: item.ingresos,
        utilidad: item.utilidad,
      })),
      distribution,
    },
  };
};

export const getProfitability = async (query: RangeInput) => {
  const range = resolveRange(query);
  const [invoices, costs, expenses, taxes, projectList] = await Promise.all([
    prisma.invoice.findMany({
      where: {
        type: 'SALE',
        status: { not: 'VOID' },
        issueDate: { gte: range.start, lte: range.end },
      },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        company: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
      },
    }),
    prisma.projectCost.findMany({
      where: { date: { gte: range.start, lte: range.end } },
      include: { project: { select: { id: true, name: true } } },
    }),
    prisma.expense.findMany({
      where: { date: { gte: range.start, lte: range.end } },
      include: { project: { select: { id: true, name: true } } },
    }),
    prisma.taxRecord.findMany({
      where: {
        status: { not: 'VOID' },
        dueDate: { gte: range.start, lte: range.end },
      },
    }),
    prisma.project.findMany({
      include: {
        company: { select: { id: true, name: true } },
        opportunity: { select: { client: { select: { id: true, firstName: true, lastName: true } } } },
      },
    }),
  ]);

  const income = invoices.reduce((sum, invoice) => sum + N(invoice.total), 0);
  const directCosts = costs.reduce((sum, cost) => sum + N(cost.amount), 0);
  const operational = expenses
    .filter((expense) => expense.kind === 'OPERATIONAL')
    .reduce((sum, expense) => sum + N(expense.amount), 0);
  const administrative = expenses
    .filter((expense) => expense.kind === 'ADMINISTRATIVE')
    .reduce((sum, expense) => sum + N(expense.amount), 0);
  const taxAmount = taxes.reduce((sum, tax) => sum + N(tax.amount), 0);
  const netProfit = income - directCosts - operational - administrative - taxAmount;
  const margin = income > 0 ? (netProfit / income) * 100 : 0;
  const round = (value: number) => round2(D(value)).toNumber();

  const projectRows = new Map<
    string,
    { id: string; name: string; client: string | null; revenue: number; directCosts: number; expenses: number }
  >();
  for (const project of projectList) {
    const client = project.opportunity?.client;
    projectRows.set(project.id, {
      id: project.id,
      name: project.name,
      client: client
        ? `${client.firstName} ${client.lastName}`
        : project.company?.name ?? null,
      revenue: 0,
      directCosts: 0,
      expenses: 0,
    });
  }
  for (const invoice of invoices) {
    if (!invoice.projectId) continue;
    const row = projectRows.get(invoice.projectId);
    if (row) row.revenue += N(invoice.total);
  }
  for (const cost of costs) {
    const row = projectRows.get(cost.projectId);
    if (row) row.directCosts += N(cost.amount);
  }
  for (const expense of expenses) {
    if (!expense.projectId) continue;
    const row = projectRows.get(expense.projectId);
    if (row) row.expenses += N(expense.amount);
  }
  const byProject = Array.from(projectRows.values())
    .map((row) => {
      const profit = row.revenue - row.directCosts - row.expenses;
      return {
        ...row,
        revenue: round(row.revenue),
        directCosts: round(row.directCosts),
        expenses: round(row.expenses),
        profit: round(profit),
        margin: row.revenue > 0 ? round((profit / row.revenue) * 100) : 0,
      };
    })
    .sort((a, b) => b.profit - a.profit);

  const clientMap = new Map<
    string,
    { id: string; name: string; revenue: number; costs: number; projectIds: Set<string> }
  >();
  for (const invoice of invoices) {
    const key = invoice.client?.id ?? invoice.company?.id ?? 'sin-cliente';
    const name = invoice.client
      ? `${invoice.client.firstName} ${invoice.client.lastName}`
      : invoice.company?.name ?? 'Sin cliente';
    if (!clientMap.has(key)) {
      clientMap.set(key, { id: key, name, revenue: 0, costs: 0, projectIds: new Set() });
    }
    const entry = clientMap.get(key)!;
    entry.revenue += N(invoice.total);
    if (invoice.projectId) entry.projectIds.add(invoice.projectId);
  }
  for (const project of projectList) {
    const client = project.opportunity?.client;
    const key = client?.id ?? project.company?.id ?? null;
    if (!key) continue;
    const entry = clientMap.get(key);
    if (!entry) continue;
    entry.projectIds.add(project.id);
  }
  for (const row of projectRows.values()) {
    for (const entry of clientMap.values()) {
      if (!entry.projectIds.has(row.id)) continue;
      entry.costs += row.directCosts + row.expenses;
    }
  }
  const byClient = Array.from(clientMap.values())
    .map((entry) => {
      const profit = entry.revenue - entry.costs;
      return {
        id: entry.id,
        name: entry.name,
        revenue: round(entry.revenue),
        costs: round(entry.costs),
        profit: round(profit),
        margin: entry.revenue > 0 ? round((profit / entry.revenue) * 100) : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const monthly = buildMonthlySeries(range, invoices, [], costs, expenses, taxes);

  return {
    range: { from: range.from, to: range.to },
    summary: {
      ingresosReconocidos: round(income),
      costosDirectos: round(directCosts),
      gastosOperativos: round(operational),
      gastosAdministrativos: round(administrative),
      impuestos: round(taxAmount),
      utilidadNeta: round(netProfit),
      margenRentabilidad: round(margin),
    },
    monthly,
    byProject,
    byClient,
  };
};

// ---------------------------------------------------------------------------
// Catálogo de cuentas e informes financieros
// ---------------------------------------------------------------------------

export const listAccountingAccounts = async () =>
  prisma.accountingAccount.findMany({
    where: { isActive: true },
    orderBy: { code: 'asc' },
    select: { id: true, code: true, name: true, type: true },
  });

const sumBy = <T>(rows: T[], value: (row: T) => number) =>
  rows.reduce((total, row) => total + value(row), 0);
const roundNum = (value: number) => round2(D(value)).toNumber();

const groupAccountLines = <T extends { accountingAccount?: { code: string; name: string } | null }>(
  rows: T[],
  value: (row: T) => number,
) => {
  const map = new Map<string, { code: string; name: string; amount: number }>();
  for (const row of rows) {
    const account = row.accountingAccount ?? { code: '—', name: 'Sin cuenta contable' };
    const key = `${account.code}|${account.name}`;
    const entry = map.get(key) ?? { code: account.code, name: account.name, amount: 0 };
    entry.amount += value(row);
    map.set(key, entry);
  }
  return Array.from(map.values())
    .map((line) => ({ ...line, amount: roundNum(line.amount) }))
    .sort((a, b) => a.code.localeCompare(b.code));
};

export const getFinancialReports = async (query: RangeInput & { report?: string }) => {
  const range = resolveRange(query);
  const asOf = endDate(range.to)!;
  const amountOf = (row: { quantity: Prisma.Decimal; unitPrice: Prisma.Decimal }) =>
    N(row.quantity) * N(row.unitPrice);

  const [sales, purchases, expenses, payables, taxes, salesPayments, purchasePayments, spendAll] =
    await Promise.all([
      prisma.invoice.findMany({
        where: { type: 'SALE', status: { not: 'VOID' }, issueDate: { gte: range.start, lte: range.end } },
        include: { accountingAccount: { select: { code: true, name: true } } },
      }),
      prisma.invoice.findMany({
        where: { type: 'PURCHASE', status: { not: 'VOID' }, issueDate: { gte: range.start, lte: range.end } },
        include: { accountingAccount: { select: { code: true, name: true } } },
      }),
      prisma.expense.findMany({
        where: { date: { gte: range.start, lte: range.end } },
        include: { accountingAccount: { select: { code: true, name: true } } },
      }),
      prisma.payable.findMany({
        where: { status: { not: 'VOID' }, registeredAt: { lte: asOf } },
        include: { payments: { select: { amount: true } } },
      }),
      prisma.taxRecord.findMany({
        where: { status: { in: ['PENDING', 'OVERDUE'] }, dueDate: { lte: asOf } },
      }),
      prisma.invoicePayment.findMany({
        where: { date: { lte: asOf }, invoice: { type: 'SALE', status: { not: 'VOID' } } },
      }),
      prisma.invoicePayment.findMany({
        where: { date: { lte: asOf }, invoice: { type: 'PURCHASE', status: { not: 'VOID' } } },
      }),
      prisma.expense.findMany({ where: { date: { lte: asOf } } }),
    ]);

  const salesAll = await prisma.invoice.findMany({
    where: { type: 'SALE', status: { not: 'VOID' }, issueDate: { lte: asOf } },
    include: { payments: { select: { amount: true } } },
  });
  const purchasesAll = await prisma.invoice.findMany({
    where: { type: 'PURCHASE', status: { not: 'VOID' }, issueDate: { lte: asOf } },
    include: { payments: { select: { amount: true } } },
  });

  const revenue = sumBy(sales, (row) => amountOf(row as any));
  const salesTax = sumBy(sales, (row) => N(row.tax));
  const costOfSales = sumBy(purchases, (row) => amountOf(row as any));
  const purchaseTax = sumBy(purchases, (row) => N(row.tax));
  const expenseBase = sumBy(expenses, (row) => amountOf(row as any));
  const expenseTax = sumBy(expenses, (row) => N(row.tax));
  const taxExpense = sumBy(taxes, (row) => N(row.amount));
  const grossProfit = revenue - costOfSales;
  const operatingProfit = grossProfit - expenseBase;
  const netIncome = operatingProfit - taxExpense;

  const receivableBalance = sumBy(salesAll, (row) => {
    const paid = row.payments.reduce((sum, payment) => sum + N(payment.amount), 0);
    return Math.max(0, N(row.total) - paid);
  });
  const purchasePayable = sumBy(purchasesAll, (row) => {
    const paid = row.payments.reduce((sum, payment) => sum + N(payment.amount), 0);
    return Math.max(0, N(row.total) - paid);
  });
  const manualPayable = sumBy(payables, (row) => {
    const paid = row.payments.reduce((sum, payment) => sum + N(payment.amount), 0);
    return Math.max(0, N(row.total) - paid);
  });
  const cashIn = sumBy(salesPayments, (row) => N(row.amount));
  const cashOutPurchases = sumBy(purchasePayments, (row) => N(row.amount));
  const cashOutExpenses = sumBy(spendAll, (row) => N(row.amount));
  const cash = cashIn - cashOutPurchases - cashOutExpenses;
  const taxesPayable = sumBy(taxes, (row) => N(row.amount));
  const totalAssets = cash + receivableBalance;
  const totalLiabilities = purchasePayable + manualPayable + taxesPayable;
  const equity = totalAssets - totalLiabilities;

  const incomeStatement = {
    revenue: roundNum(revenue),
    costOfSales: roundNum(costOfSales),
    grossProfit: roundNum(grossProfit),
    operatingExpenses: roundNum(expenseBase),
    operatingProfit: roundNum(operatingProfit),
    taxes: roundNum(taxExpense),
    netIncome: roundNum(netIncome),
    salesTax: roundNum(salesTax),
    purchaseTax: roundNum(purchaseTax),
    expenseTax: roundNum(expenseTax),
    revenueLines: groupAccountLines(sales, (row) => amountOf(row as any)),
    expenseLines: groupAccountLines(expenses, (row) => amountOf(row as any)),
    costLines: groupAccountLines(purchases, (row) => amountOf(row as any)),
  };

  const balanceSheet = {
    asOf: range.to,
    assets: [
      { code: '1101', name: 'Caja y bancos', amount: roundNum(cash) },
      { code: '1102', name: 'Cuentas por cobrar', amount: roundNum(receivableBalance) },
    ],
    liabilities: [
      { code: '2101', name: 'Cuentas por pagar', amount: roundNum(purchasePayable + manualPayable) },
      { code: '2201', name: 'Impuestos por pagar', amount: roundNum(taxesPayable) },
    ],
    equity: [
      { code: '3201', name: 'Resultados acumulados', amount: roundNum(equity) },
    ],
    totalAssets: roundNum(totalAssets),
    totalLiabilities: roundNum(totalLiabilities),
    totalEquity: roundNum(equity),
    totalLiabilitiesAndEquity: roundNum(totalLiabilities + equity),
  };

  return {
    range: { from: range.from, to: range.to },
    report: query.report ?? 'income-statement',
    incomeStatement,
    balanceSheet,
  };
};
