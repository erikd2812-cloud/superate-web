const foundations = [
  {
    number: "01",
    title: "Identidad propia",
    description: "Usuarios, perfiles y permisos administrados por esta plataforma.",
  },
  {
    number: "02",
    title: "Especialidades",
    description: "Un catálogo organizado para explorar y consultar especialidades.",
  },
  {
    number: "03",
    title: "Gestión",
    description: "Solicitudes, seguimiento y herramientas administrativas.",
  },
];

export default function HomePage() {
  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Supérate, inicio">
          <span className="brand-mark">S</span>
          <span>supérate</span>
        </a>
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
            <a className="primary-action" href="/login">Acceder a Supérate</a>
            <span className="secondary-action">Versión 0.1.0</span>
          </div>
        </div>

        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit-core">
            <span>S</span>
          </div>
          <div className="orbit-label label-top">APRENDE</div>
          <div className="orbit-label label-bottom">SUPÉRATE</div>
          <div className="spark spark-one" />
          <div className="spark spark-two" />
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
