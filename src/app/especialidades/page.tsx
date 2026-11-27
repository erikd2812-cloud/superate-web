import Image from "next/image";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import "./specialties.css";

export const metadata = {
  title: "Especialidades",
};

type SearchParams = Promise<{
  q?: string;
  category?: string;
}>;

export default async function SpecialtiesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const requestedCategoryId = params.category ?? "";
  const parsedCategoryId = requestedCategoryId ? Number(requestedCategoryId) : null;
  const categoryId = parsedCategoryId !== null && Number.isInteger(parsedCategoryId) ? parsedCategoryId : null;
  const supabase = await createClient();

  const [
    { data: categories, error: categoriesError },
    { count: catalogCount, error: countError },
  ] = await Promise.all([
    supabase.from("specialty_categories").select("id, name").order("sort_order"),
    supabase.from("specialties").select("id", { count: "exact", head: true }).not("code", "is", null),
  ]);

  const categoryNames = new Map(
    (categories ?? []).map((category) => [String(category.id), category.name]),
  );

  let specialtiesQuery = supabase
    .from("specialties")
    .select("id, code, name, badge_path, category_id")
    .not("code", "is", null)
    .order("name");

  if (query) specialtiesQuery = specialtiesQuery.ilike("name", `%${query}%`);
  if (categoryId !== null) specialtiesQuery = specialtiesQuery.eq("category_id", categoryId);

  const { data: specialties, error: specialtiesError } = await specialtiesQuery;

  if (categoriesError) console.error("[Especialidades] Error cargando categorías:", categoriesError);
  if (countError) console.error("[Especialidades] Error contando el catálogo:", countError);
  if (specialtiesError) console.error("[Especialidades] Error cargando especialidades:", specialtiesError);

  const pageError = categoriesError || countError || specialtiesError;
  const hasOfficialCatalog = (catalogCount ?? 0) > 0;

  return (
    <main className="catalog-shell">
      <header className="catalog-topbar">
        <Link className="brand" href="/" aria-label="Supérate, inicio">
          <Image src="/superate-logo.svg" alt="" width={30} height={54} priority className="brand-logo" />
          <span>supérate</span>
        </Link>
        <Link className="catalog-home-link" href="/">Inicio</Link>
      </header>

      <section className="catalog-heading">
        <p className="eyebrow">CATÁLOGO OFICIAL</p>
        <h1>Especialidades</h1>
        <p>Explora las especialidades disponibles y encuentra la que deseas desarrollar.</p>
      </section>

      <form className="catalog-filters" action="/especialidades" method="get">
        <label className="catalog-search">
          <span>Buscar por nombre</span>
          <input type="search" name="q" defaultValue={query} placeholder="Escribe el nombre de una especialidad" />
        </label>
        <label className="catalog-category">
          <span>Categoría</span>
          <select name="category" defaultValue={categoryId === null ? "" : String(categoryId)}>
            <option value="">Todas las categorías</option>
            {(categories ?? []).map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
        <button className="catalog-submit" type="submit">Buscar</button>
      </form>

      {!hasOfficialCatalog ? (
        <section className="catalog-empty">
          <span className="catalog-empty-mark">✦</span>
          <h2>Estamos preparando el catálogo oficial.</h2>
          <p>Las especialidades aparecerán aquí cuando terminemos de incorporar el catálogo maestro y sus códigos identificativos.</p>
        </section>
      ) : pageError ? (
        <section className="catalog-empty">
          <h2>No se pudo cargar completamente el catálogo.</h2>
          <p>Se produjo un error al consultar las categorías o las especialidades. El problema queda registrado para su diagnóstico.</p>
        </section>
      ) : specialties?.length ? (
        <>
          <p className="catalog-results">{specialties.length} especialidad(es) encontradas</p>
          <section className="catalog-grid" aria-label="Resultados de especialidades">
            {specialties.map((specialty) => {
              const categoryName = categoryNames.get(String(specialty.category_id)) ?? "Categoría no asociada";
              const badgePath = specialty.badge_path?.replace(/^\/+/, "").trim();
              const badgeUrl = badgePath
                ? supabase.storage.from("specialty-badges").getPublicUrl(badgePath).data.publicUrl
                : null;

              return (
                <article className="specialty-card" key={specialty.id}>
                  <div className="specialty-badge">
                    {badgeUrl ? (
                      <img
                        src={badgeUrl}
                        alt={`Insignia de ${specialty.name}`}
                        width={104}
                        height={104}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span aria-label="Insignia pendiente">✦</span>
                    )}
                  </div>
                  <div className="specialty-card-copy">
                    <span className="specialty-code">{specialty.code}</span>
                    <h2>{specialty.name}</h2>
                    <p>{categoryName}</p>
                  </div>
                </article>
              );
            })}
          </section>
        </>
      ) : (
        <section className="catalog-empty">
          <h2>No encontramos resultados.</h2>
          <p>Prueba con otro nombre o selecciona una categoría diferente.</p>
          <Link href="/especialidades">Limpiar filtros</Link>
        </section>
      )}

      <footer className="catalog-footer">SUPÉRATE WEB · CATÁLOGO DE ESPECIALIDADES</footer>
    </main>
  );
}
