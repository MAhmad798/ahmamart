-- AhmaMart — indexes that keep product lists, search and category pages fast when you have hundreds or thousands of products.
-- OPTIONAL but recommended once you pass ~100 products. Run ONCE in Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- It only adds indexes: no data, no policies and no columns are changed, and the site works the same with or without it.
--
-- What it speeds up:
--   * category pages / home blocks  : products of a category, newest first, in pages of 24
--   * sorting                       : by price and newest
--   * "Super Deals" / "Just for you": the newest in-stock and discounted products
--   * search                        : name and description contain a word (trigram indexes)
--   * photos and variants of a page : looked up by product id

create extension if not exists pg_trgm with schema extensions;

do $$
declare
  stmt text;
  stmts text[] := array[
    'create index if not exists products_category_id_idx   on public.products (category_id, id)',
    'create index if not exists products_price_idx         on public.products (price, id)',
    'create index if not exists products_newest_idx        on public.products (id desc) where stock > 0',
    'create index if not exists products_deals_idx         on public.products (id desc) where compare_at_price is not null and stock > 0',
    'create index if not exists products_name_trgm_idx     on public.products using gin (name extensions.gin_trgm_ops)',
    'create index if not exists products_desc_trgm_idx     on public.products using gin (description extensions.gin_trgm_ops)',
    'create index if not exists product_images_pid_idx     on public.product_images (product_id, sort_order)',
    'create index if not exists product_variants_pid_idx   on public.product_variants (product_id, sort_order)'
  ];
begin
  foreach stmt in array stmts loop
    begin
      execute stmt;
    exception when others then
      -- a table / column that your project does not have, or pg_trgm installed in another schema: skip that one index
      raise notice 'skipped: % (%)', stmt, sqlerrm;
    end;
  end loop;
end $$;

analyze public.products;

select 'OK - catalogue indexes installed' as result,
       (select count(*) from pg_indexes where schemaname = 'public' and indexname in
         ('products_category_id_idx','products_price_idx','products_newest_idx','products_deals_idx','products_name_trgm_idx','products_desc_trgm_idx','product_images_pid_idx','product_variants_pid_idx')) as indexes_ready,
       (select count(*) from public.products) as products;
