// An explicit empty value uses the frontend origin and its /api proxy.
export const API_BASE_URL = process.env.REACT_APP_API_BASE_URL ?? 'http://localhost:5000';
