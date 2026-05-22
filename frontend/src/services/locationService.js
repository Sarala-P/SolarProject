import axios from 'axios';

const client = axios.create({
  baseURL: '/api/v1/location',
  timeout: 20000,
});

export async function searchLocations(query) {
  const { data } = await client.get('/search', { params: { q: query } });
  return data;
}

export async function reverseGeocode(lat, lon) {
  const { data } = await client.get('/reverse', { params: { lat, lon } });
  return data;
}

function geolocationErrorMessage(err) {
  if (!err) return 'Could not get your location';
  switch (err.code) {
    case 1:
      return 'Location permission denied. Allow location access in your browser, or search for your city.';
    case 2:
      return 'Location unavailable on this device. Please search for your city instead.';
    case 3:
      return 'Location request timed out. Try again or search your city manually.';
    default:
      return err.message || 'Could not get your location';
  }
}

/**
 * Collects the best GPS fix over ~14s. Desktop/laptop browsers often report
 * 50–100 km accuracy (IP/Wi‑Fi). We still reverse-geocode those coords but
 * flag lowAccuracy so the UI warns the user to confirm city/state.
 */
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported in this browser'));
      return;
    }

    const REJECT_ACCURACY_M = 250000;
    const LOW_ACCURACY_M = 15000;
    const GOOD_ACCURACY_M = 500;
    const MAX_WAIT_MS = 14000;

    let best = null;
    let watchId = null;
    let settled = false;

    const cleanup = () => {
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const finish = (pos) => {
      if (settled) return;
      settled = true;
      cleanup();
      clearTimeout(timer);

      const accuracy = pos.coords.accuracy ?? Infinity;
      if (accuracy > REJECT_ACCURACY_M) {
        reject(new Error(
          `Location accuracy is extremely low (~${Math.round(accuracy / 1000)} km). `
          + 'Please search for your city instead.'
        ));
        return;
      }

      resolve({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracyMeters: Math.round(accuracy),
        lowAccuracy: accuracy > LOW_ACCURACY_M,
      });
    };

    const onSuccess = (pos) => {
      if (!best || pos.coords.accuracy < best.coords.accuracy) {
        best = pos;
      }
      if (pos.coords.accuracy <= GOOD_ACCURACY_M) {
        finish(pos);
      }
    };

    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      clearTimeout(timer);
      reject(new Error(geolocationErrorMessage(err)));
    };

    const timer = setTimeout(() => {
      if (best) {
        finish(best);
      } else {
        settled = true;
        cleanup();
        reject(new Error('Location request timed out. Try again or search your city.'));
      }
    }, MAX_WAIT_MS);

    const options = { enableHighAccuracy: true, timeout: MAX_WAIT_MS, maximumAge: 0 };
    const fallbackOptions = { enableHighAccuracy: false, timeout: MAX_WAIT_MS, maximumAge: 0 };

    watchId = navigator.geolocation.watchPosition(onSuccess, () => {}, options);
    navigator.geolocation.getCurrentPosition(onSuccess, () => {}, options);
    navigator.geolocation.getCurrentPosition(onSuccess, () => {}, fallbackOptions);
    navigator.geolocation.getCurrentPosition(() => {}, onError, options);
  });
}
