export type PickedLocation = {
  label: string;
  latitude: number;
  longitude: number;
};

export type Coordinates = {
  latitude: number;
  longitude: number;
};

/** Asks the browser for the device position. Rejects with a readable message. */
export const getCurrentCoordinates = (): Promise<Coordinates> =>
  new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("This browser does not support location."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(new Error("Location permission is blocked. Allow location access in your browser, then try again."));
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          reject(new Error("Your current location is not available right now."));
        } else {
          reject(new Error("Location request timed out. Please try again."));
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  });

/**
 * Turns coordinates into a short place name with the free OpenStreetMap
 * Nominatim service. Falls back to plain coordinates when offline or blocked.
 */
export const reverseGeocode = async (latitude: number, longitude: number): Promise<string> => {
  const fallback = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&addressdetails=1&lat=${latitude}&lon=${longitude}`,
      { headers: { Accept: "application/json" } },
    );
    if (!response.ok) return fallback;
    const data = (await response.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };
    const address = data.address ?? {};
    const parts = [
      address.road ?? address.neighbourhood ?? address.suburb ?? address.hamlet,
      address.city ?? address.town ?? address.village ?? address.county,
      address.state,
    ].filter(Boolean);
    return parts.length ? parts.join(", ") : data.display_name || fallback;
  } catch {
    return fallback;
  }
};
