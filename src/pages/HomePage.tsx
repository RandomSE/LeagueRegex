function openHash(hash: string) {
  window.location.hash = hash;
}

export function HomePage() {
  return (
    <main className="home">
      <section className="home-card">
        <h1>LeagueRegex</h1>
        <p>Map filters and build loadouts.</p>
        <div className="home-actions">
          <button type="button" className="primary" onClick={() => openHash("#/map")}>
            Map mods
          </button>
          <button type="button" className="primary" onClick={() => openHash("#/loadout")}>
            Loadouts
          </button>
          <button type="button" className="primary" onClick={() => openHash("#/craft")}>
            Crafting
          </button>
        </div>
        <p className="note">This tool is not affiliated with or endorsed by GGG.</p>
      </section>
    </main>
  );
}
