export type LatLng = { lat: number; lng: number };

export type Trader = {
  id: number;
  lat: number; // approximate (blurred) position
  lng: number;
  count: number; // how many of the user's wishlist cards this trader has
};

const M_PER_DEG = 111_320;

export async function findMatches(center: LatLng, radiusM: number): Promise<Trader[]> {
  await new Promise((resolve) => setTimeout(resolve, 600));
  const howMany = Math.floor(Math.random() * 5); // 0 to 4 traders
  return Array.from({ length: howMany }, (_, i) => {
    const angle = Math.random() * 2 * Math.PI;
    const dist = Math.sqrt(Math.random()) * radiusM * 0.9;
    return {
      id: i + 1,
      lat: center.lat + (Math.sin(angle) * dist) / M_PER_DEG,
      lng:
        center.lng +
        (Math.cos(angle) * dist) / (M_PER_DEG * Math.cos((center.lat * Math.PI) / 180)),
      count: 1 + Math.floor(Math.random() * 5),
    };
  });
}
