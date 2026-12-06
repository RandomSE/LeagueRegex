import { lazy, Suspense, useEffect, useState } from "react";
import { HomePage } from "./pages/HomePage";
import { LoadoutPage } from "./pages/LoadoutPage";
import { MapPage } from "./pages/MapPage";
import { routeFromHash, type RouteId } from "./router";

const CraftPlanner = lazy(() => import("./pages/CraftPlanner"));

export function App() {
  const [route, setRoute] = useState<RouteId>(() => routeFromHash(window.location.hash));

  useEffect(() => {
    function onHashChange() {
      setRoute(routeFromHash(window.location.hash));
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  if (route === "map") return <MapPage />;
  if (route === "loadout") return <LoadoutPage />;
  if (route === "craft") {
    return (
      <Suspense fallback={<main className="loadout-page"><p>Loading crafting.</p></main>}>
        <main className="loadout-page">
          <div className="title-row">
            <h1>Crafting</h1>
            <button
              type="button"
              onClick={() => {
                window.location.hash = "#/";
              }}
            >
              Home
            </button>
          </div>
          <CraftPlanner />
        </main>
      </Suspense>
    );
  }
  return <HomePage />;
}
