import { useEffect, useState } from "react";
import { HomePage } from "./pages/HomePage";
import { LoadoutPage } from "./pages/LoadoutPage";
import { MapPage } from "./pages/MapPage";
import { routeFromHash, type RouteId } from "./router";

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
  return <HomePage />;
}
