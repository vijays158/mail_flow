import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Loads data from the API and re-loads whenever `deps` change or `reload()` is called.
//
//   const { data, error, loading, reload } = useApiData(() => getContacts(params), [params]);
//
// - The previous data stays on screen while new data loads (no flicker in tables).
// - Responses that arrive out of order are ignored, so a slow old request can't
//   overwrite a newer one (important for search-as-you-type).
export function useApiData(fetcher, deps) {
  // Always call the latest fetcher (it closes over the current params) without
  // making it an effect dependency. Layout effects run before normal effects.
  const fetcherRef = useRef(fetcher);
  useLayoutEffect(() => {
    fetcherRef.current = fetcher;
  });

  const [version, setVersion] = useState(0);
  const requestKey = JSON.stringify(deps) + ':' + version;
  const [state, setState] = useState({ data: null, error: null, key: null });

  useEffect(() => {
    let ignore = false;
    fetcherRef
      .current()
      .then((data) => !ignore && setState({ data, error: null, key: requestKey }))
      .catch((err) => !ignore && setState((prev) => ({ data: prev.data, error: err.message, key: requestKey })));
    return () => {
      ignore = true;
    };
  }, [requestKey]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return { data: state.data, error: state.error, loading: state.key !== requestKey, reload };
}
