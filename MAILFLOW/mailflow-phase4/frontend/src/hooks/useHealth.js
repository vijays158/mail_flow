import { useCallback, useEffect, useState } from 'react';
import { getHealth } from '../services/health.service';

// Loads the backend health status and exposes loading / error / refresh.
export function useHealth() {
  const [state, setState] = useState({ health: null, error: null, loading: true });
  // Bumping this number re-runs the effect below, which re-fetches.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    // `ignore` prevents a slow, outdated request from overwriting a newer result
    // (or updating state after the component unmounts).
    let ignore = false;
    getHealth()
      .then((health) => !ignore && setState({ health, error: null, loading: false }))
      .catch((err) => !ignore && setState({ health: null, error: err.message, loading: false }));
    return () => {
      ignore = true;
    };
  }, [reloadKey]);

  const refresh = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true }));
    setReloadKey((key) => key + 1);
  }, []);

  return { ...state, refresh };
}
