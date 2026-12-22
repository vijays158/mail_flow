import { createContext } from 'react';

// The context object lives in its own file so the Provider file exports only a component
// (keeps Vite's fast refresh working).
export const ToastContext = createContext(null);
