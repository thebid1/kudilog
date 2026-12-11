-- Narrow outflows.tag to ('restock', 'other') per updated business outflow spec
UPDATE public.outflows
  SET tag = 'other'
  WHERE tag = 'food_personal';

ALTER TABLE public.outflows
  DROP CONSTRAINT IF EXISTS outflows_tag_check;

ALTER TABLE public.outflows
  ADD CONSTRAINT outflows_tag_check CHECK (tag IN ('restock', 'other'));
