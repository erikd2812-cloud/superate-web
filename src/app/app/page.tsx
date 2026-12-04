import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { submitSpecialtyRequest } from "@/app/actions/specialty-requests";
import { getProfilePhoto } from "@/lib/profile-photos";
import { ProfilePhoto } from "@/components/profile-photo";

export const metadata = {
  title: "Mi espacio",
};

type SearchParams = Promise<{
  q?: string;
  category?: string;
  level?: string;
  request?: string;
}>;

type Category = { id: number; name: string };
type Level = { id: number; code: string };
type Specialty = {
  id: number;
  name: string;
  prerequisite_name: string | null;
  category_id: number | null;
  badge_path: string | null;
  specialty_levels: { code: string }[];
  request_status?: "pending" | "approved";
};

export default async function AppHomePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims) {
    redirect("/login");
  }

  const { data: accessData } = await supabase.from("user_access").select("status,admin_role").eq("user_id", authData.claims.sub).maybeSingle();
  if (accessData?.status !== "approved") redirect("/pending");
  const profilePhoto = await getProfilePhoto(supabase, authData.claims.sub);

  const email =
    typeof authData.claims.email === "string"
      ? authData.claims.email.toLowerCase()
      : "";
  const isAdmin = accessData?.admin_role === "PRIMARY_ADMIN";
  const { data: userData } = await supabase.auth.getUser();
  const metadata = userData.user?.user_metadata ?? {};
  const accountName =
    (typeof metadata.username === "string" && metadata.username.trim()) ||
    (typeof metadata.user_name === "string" && metadata.user_name.trim()) ||
    (typeof metadata.name === "string" && metadata.name.trim()) ||
    "Tu cuenta";

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const selectedCategory = params.category ?? "";
  const selectedLevel = params.level ?? "";
  const requestStatus = params.request ?? "";

  const [categoriesResult, levelsResult, userRequestsResult] = await Promise.all([
    supabase.from("specialty_categories").select("id, name").order("sort_order"),
    supabase.from("specialty_levels").select("id, code").order("sort_order"),
    supabase.from("specialty_requests").select("specialty_id, status").eq("user_id", authData.claims.sub).in("status", ["pending", "approved"]).is("revoked_at", null),
  ]);

  let specialtiesQuery = supabase
    .from("specialties")
    .select(
      "id, name, prerequisite_name, category_id, badge_path, specialty_levels(code)",
    )
    .order("name")
    .limit(1000);

  if (query) specialtiesQuery = specialtiesQuery.ilike("name", `%${query}%`);
  if (selectedCategory) {
    specialtiesQuery = specialtiesQuery.eq("category_id", Number(selectedCategory));
  }
  if (selectedLevel) {
    specialtiesQuery = specialtiesQuery.eq("level_id", Number(selectedLevel));
  }

  const specialtiesResult = await specialtiesQuery;
  const categories = (categoriesResult.data ?? []) as Category[];
  const levels = (levelsResult.data ?? []) as Level[];
  const categoryNames = new Map(
    categories.map((category) => [String(category.id), category.name]),
  );
  const requestedSpecialties = new Map(
    (userRequestsResult.data ?? []).map((request) => [request.specialty_id, request.status as "pending" | "approved"]),
  );
  const specialties = ((specialtiesResult.data ?? []) as Specialty[]).map((specialty) => ({
    ...specialty,
    request_status: requestedSpecialties.get(specialty.id),
  }));

  return (
    <main className="shell">

      <section className="workspace catalog-workspace">
        <p className="eyebrow">
          <span className="status-dot" /> SESIÓN AUTENTICADA
        </p>
        <h1>Tu espacio<br /><span>Supérate.</span></h1>
        <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "18px 0" }}><Link href="/app/cuenta" aria-label="Abrir Mi cuenta" title="Abrir Mi cuenta" style={{ display: "inline-flex", borderRadius: "50%", cursor: "pointer" }}><ProfilePhoto src={profilePhoto.url} objectKey={profilePhoto.objectKey} size={54} /></Link><span style={{ color: "#b0b6b2", fontSize: 13 }}>Tu perfil personal</span></div>
        <p className="intro">
          Has iniciado sesión como {accountName}. Explora el catálogo de especialidades
          y encuentra lo que quieres aprender.
        </p>

        {requestStatus ? (
          <div className={`request-feedback ${requestStatus === "submitted" ? "request-success" : "request-error"}`} role="status">
            {requestStatus === "submitted" ? "Solicitud enviada. Quedará pendiente de revisión." : null}
            {requestStatus === "completed" ? "Especialidad marcada como completada y acreditada automáticamente." : null}
            {requestStatus === "prerequisite" ? "No puedes solicitar esta especialidad: primero debes tener acreditado su requisito previo." : null}
            {requestStatus === "duplicate" ? "Ya existe una solicitud pendiente o una acreditación para esta especialidad." : null}
            {requestStatus === "invalid" ? "La especialidad seleccionada no es válida." : null}
            {requestStatus === "error" ? "No se pudo enviar la solicitud. Inténtalo de nuevo." : null}
          </div>
        ) : null}

        <section className="catalog-section" aria-labelledby="catalog-title">
          <div className="catalog-heading">
            <div>
              <p className="eyebrow">CATÁLOGO</p>
              <h2 id="catalog-title">Especialidades</h2>
            </div>
            <span className="catalog-count">
              {specialtiesResult.error ? "—" : specialties.length} resultados
            </span>
          </div>

          <form className="catalog-filters" action="/app" method="get">
            <label className="catalog-search">
              <span>Buscar especialidad</span>
              <input
                type="search"
                name="q"
                placeholder="Escribe un nombre..."
                defaultValue={query}
              />
            </label>
            <label>
              <span>Categoría</span>
              <select name="category" defaultValue={selectedCategory}>
                <option value="">Todas</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Nivel</span>
              <select name="level" defaultValue={selectedLevel}>
                <option value="">Todos</option>
                {levels.map((level) => (
                  <option key={level.id} value={level.id}>
                    {level.code}
                  </option>
                ))}
              </select>
            </label>
            <div className="catalog-filter-actions">
              <button className="login-submit" type="submit">Filtrar</button>
              <Link className="catalog-reset" href="/app">Limpiar</Link>
            </div>
          </form>

          {specialtiesResult.error || categoriesResult.error || levelsResult.error || userRequestsResult.error ? (
            <div className="workspace-panel">
              <h3>No se pudo cargar el catálogo</h3>
              <p>Comprueba la conexión de Supabase y vuelve a intentarlo.</p>
            </div>
          ) : specialties.length === 0 ? (
            <div className="workspace-panel">
              <h3>No hay resultados</h3>
              <p>Prueba con otro nombre, categoría o nivel.</p>
            </div>
          ) : (
            <div className="specialty-grid">
              {specialties.map((specialty) => {
                const categoryName =
                  categoryNames.get(String(specialty.category_id)) ?? "Categoría no asociada";
                const badgePath = specialty.badge_path?.replace(/^\/+/, "").trim();
                const badgeUrl = badgePath
                  ? supabase.storage.from("specialty-badges").getPublicUrl(badgePath).data.publicUrl
                  : null;

                return (
                  <article className="specialty-card" key={specialty.id}>
                    <div className="specialty-card-top">
                      <div className="specialty-badge">
                        {badgeUrl ? (
                          <img
                            src={badgeUrl}
                            alt={`Insignia de ${specialty.name}`}
                            width={76}
                            height={76}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span aria-label="Insignia pendiente">✦</span>
                        )}
                      </div>
                      <span className="specialty-level">
                        Nivel {specialty.specialty_levels?.[0]?.code ?? "—"}
                      </span>
                    </div>
                    <h3>{specialty.name}</h3>
                    <p>{categoryName}</p>
                    {specialty.prerequisite_name ? (
                      <p className="specialty-prerequisite">
                        Requisito previo: {specialty.prerequisite_name}
                      </p>
                    ) : null}
                    <form action={submitSpecialtyRequest}>
                      <input type="hidden" name="specialty_id" value={specialty.id} />
                      <button className="specialty-request-button" type="submit" disabled={Boolean(specialty.request_status)}>{specialty.request_status === "approved" ? "Especialidad acreditada" : specialty.request_status === "pending" ? "Solicitud pendiente" : isAdmin ? "Marcar como completada" : "Solicitar especialidad"}</button>
                    </form>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
