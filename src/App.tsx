import { lazy, Suspense, useEffect, useState } from "react";
import { HomePage } from "./pages/HomePage";
import { routeFromHash, type RouteId } from "./router";

const MapPage = lazy(() => import("./pages/MapPage"));
const LoadoutPage = lazy(() => import("./pages/LoadoutPage"));
const CraftPlanner = lazy(() => import("./pages/CraftPlanner"));

function Loading({ label }: { label: string }) {
  return (
    <main className="loadout-page">
      <p>Loading {label}.</p>
    </main>
  );
}

export function App() {
  const [route, setRoute] = useState<RouteId>(() => routeFromHash(window.location.hash));

  useEffect(() => {
    function onHashChange() {
      setRoute(routeFromHash(window.location.hash));
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  if (route === "map") {
    return (
      <Suspense fallback={<Loading label="map mods" />}>
        <MapPage />
      </Suspense>
    );
  }
  if (route === "loadout") {
    return (
      <Suspense fallback={<Loading label="loadouts" />}>
        <LoadoutPage />
      </Suspense>
    );
  }
  if (route === "craft") {
    return (
      <Suspense fallback={<Loading label="crafting" />}>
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
