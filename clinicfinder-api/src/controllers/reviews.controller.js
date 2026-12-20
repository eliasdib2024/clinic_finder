import * as reviews from '../services/reviews.service.js';

export const forPublicDoctor = async (req, res) => {
  res.set('Cache-Control', 'public, max-age=30');
  res.json(await reviews.forPublicDoctor(req.params.id, req.validatedQuery));
};
export const mine = async (req, res) => res.json(await reviews.mine(req.user));
export const save = async (req, res) => {
  const result = await reviews.save(req.user, req.params.doctorId, req.body);
  res.status(result.created ? 201 : 200).json(result);
};
export const removeMine = async (req, res) => res.json(await reviews.removeMine(req.user, req.params.doctorId));
export const received = async (req, res) => res.json(await reviews.received(req.user, req.validatedQuery));
export const list = async (req, res) => {
  const { page, pageSize, ...filters } = req.validatedQuery;
  res.json(await reviews.list(filters, { page, pageSize }));
};
export const setVisibility = async (req, res) => res.json(await reviews.setVisibility(req.user.id, req.params.id, req.body));
