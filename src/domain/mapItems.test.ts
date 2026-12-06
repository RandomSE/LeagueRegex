import { describe, expect, it } from "vitest";
import { mapChoiceId, mapListings, readMapIdentity } from "./mapItems";

describe("map listings", () => {
  it("includes Nightmare Map and Vaal Temple Map as plain bases", () => {
    const listings = mapListings();
    expect(listings.some((listing) => listing.itemType === "Nightmare Map" && listing.label === "Nightmare Map")).toBe(
      true,
    );
    expect(listings.some((listing) => listing.itemType === "Vaal Temple Map")).toBe(true);
    expect(listings.some((listing) => listing.label === "Abyss Scarab")).toBe(false);
    const ids = listings.map((listing) => mapChoiceId(listing.itemType, listing.itemName));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("reads a unique map and a blighted base", () => {
    const unique = readMapIdentity({ option: "Map", discriminator: "map" }, "Poorjoy's Asylum");
    const blighted = readMapIdentity({ option: "10021", discriminator: "blighted" }, undefined);
    expect(unique.ok && unique.identity?.label).toBe("Poorjoy's Asylum Map");
    expect(blighted.ok && blighted.identity?.label).toBe("Blighted Map (Strand)");
    expect(readMapIdentity("Vaal Regalia", undefined).ok).toBe(false);
  });
});