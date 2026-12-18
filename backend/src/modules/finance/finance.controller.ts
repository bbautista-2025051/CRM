import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './finance.service';

export const dashboard = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.getFinanceDashboard(req.validated.query);
  res.status(200).json({ data });
});

export const listAccountingAccounts = asyncHandler(async (_req: Request, res: Response) => {
  const data = await service.listAccountingAccounts();
  res.status(200).json({ data });
});

export const reports = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.getFinancialReports(req.validated.query as any);
  res.status(200).json({ data });
});

export const partyFinance = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ data: await service.getPartyFinance(req.validated.query) });
});

export const listInvoices = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json(await service.listInvoices(req.validated.query));
});

export const getInvoice = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ data: await service.getInvoice(req.validated.params.id) });
});

export const createInvoice = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.createInvoice(req.validated.body, req.auth.user.id);
  res.status(201).json({ data, message: 'Factura creada correctamente' });
});

export const updateInvoice = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.updateInvoice(
    req.validated.params.id,
    req.validated.body,
    req.auth.user.id,
  );
  res.status(200).json({ data, message: 'Factura actualizada' });
});

export const voidInvoice = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.voidInvoice(req.validated.params.id, req.auth.user.id);
  res.status(200).json({ data, message: 'Factura anulada' });
});

export const addInvoicePayment = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.addInvoicePayment(
    req.validated.params.id,
    req.validated.body,
    req.auth.user.id,
  );
  res.status(201).json({ data, message: 'Pago registrado' });
});

export const listReceivables = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json(await service.listReceivables(req.validated.query));
});

export const listPayables = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json(await service.listPayables(req.validated.query));
});

export const getPayable = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ data: await service.getPayable(req.validated.params.id) });
});

export const createPayable = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.createPayable(req.validated.body, req.auth.user.id);
  res.status(201).json({ data, message: 'Cuenta por pagar registrada' });
});

export const updatePayable = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.updatePayable(req.validated.params.id, req.validated.body);
  res.status(200).json({ data, message: 'Cuenta por pagar actualizada' });
});

export const voidPayable = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.voidPayable(req.validated.params.id, req.auth.user.id);
  res.status(200).json({ data, message: 'Cuenta por pagar anulada' });
});

export const addPayablePayment = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.addPayablePayment(
    req.validated.params.id,
    req.validated.body,
    req.auth.user.id,
  );
  res.status(201).json({ data, message: 'Pago registrado' });
});

export const listProjectsFinance = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ data: await service.listProjectsFinance(req.validated.query) });
});

export const getProjectFinance = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({
    data: await service.getProjectFinance(req.validated.params.id, req.validated.query),
  });
});

export const addProjectCost = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.addProjectCost(
    req.validated.params.id,
    req.validated.body,
    req.auth.user.id,
  );
  res.status(201).json({ data, message: 'Costo registrado' });
});

export const updateProjectCost = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.updateProjectCost(req.validated.params.id, req.validated.body);
  res.status(200).json({ data, message: 'Costo actualizado' });
});

export const deleteProjectCost = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteProjectCost(req.validated.params.id);
  res.status(204).send();
});

export const listExpenses = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json(await service.listExpenses(req.validated.query));
});

export const createExpense = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.createExpense(req.validated.body, req.auth.user.id);
  res.status(201).json({ data, message: 'Gasto registrado' });
});

export const updateExpense = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.updateExpense(req.validated.params.id, req.validated.body);
  res.status(200).json({ data, message: 'Gasto actualizado' });
});

export const deleteExpense = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteExpense(req.validated.params.id);
  res.status(204).send();
});

export const listTaxes = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json(await service.listTaxes(req.validated.query));
});

export const createTax = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) return;
  const data = await service.createTax(req.validated.body, req.auth.user.id);
  res.status(201).json({ data, message: 'Impuesto registrado' });
});

export const updateTax = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.updateTax(req.validated.params.id, req.validated.body);
  res.status(200).json({ data, message: 'Impuesto actualizado' });
});

export const deleteTax = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteTax(req.validated.params.id);
  res.status(204).send();
});

export const profitability = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ data: await service.getProfitability(req.validated.query) });
});
