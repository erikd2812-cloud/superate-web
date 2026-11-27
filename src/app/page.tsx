import Image from "next/image";
import Link from "next/link";

const foundations = [
  { number: "01", title: "Identidad propia", description: "Usuarios, perfiles y permisos administrados por esta plataforma." },
  { number: "02", title: "Especialidades", description: "Un catálogo organizado para explorar y consultar especialidades." },
  { number: "03", title: "Gestión", description: "Solicitudes, seguimiento y herramientas administrativas." },
];

export default function HomePage() {
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Supérate, inicio">
          <Image src="/superate-logo.svg" alt="" width={30} height={54} priority className="brand-logo" />
          <span>supérate</span>
        </Link>
        <span className="environment">PLATAFORMA WEB</span>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> NUEVA PLATAFORMA INDEPENDIENTE</p>
          <h1>Aprender, crecer<br /><span>y superarte.</span></h1>
          <p className="intro">
            Estamos construyendo el espacio web de Supérate: una plataforma propia
            para descubrir especialidades, desarrollar habilidades y gestionar tu progreso.
          </p>
          <div className="hero-actions">
            <Link className="primary-action" href="/login">Acceder a Supérate</Link>
            <span className="secondary-action">Versión 2.0.0.374</span>
            <Link className="secondary-action" href="/especialidades">Explorar especialidades</Link>
          </div>
        </div>

        <div className="hero-logo-wrap">
          <Image
            src="/superate-logo.svg"
            alt="Logotipo oficial de Supérate: llamas doradas y naranjas, una cruz y formas azules"
            width={300}
            height={535}
            priority
            sizes="(max-width: 720px) 210px, 270px"
            className="hero-logo"
          />
        </div>
      </section>

      <section className="foundations" aria-labelledby="foundations-title">
        <div className="section-heading">
          <p className="eyebrow">LOS PILARES</p>
          <h2 id="foundations-title">Una plataforma. Muchas posibilidades.</h2>
        </div>
        <div className="foundation-grid">
          {foundations.map((item) => (
            <article className="foundation-card" key={item.number}>
              <span className="card-number">{item.number}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="footer">
        <span>SUPÉRATE WEB</span>
        <span>Un proyecto independiente · 2026</span>
      </footer>
    </main>
  );
}
