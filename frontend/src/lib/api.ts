import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30_000,
});

api.interceptors.request.use((cfg) => {
  const token = sessionStorage.getItem("bp.token");
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      sessionStorage.removeItem("bp.token");
      if (location.pathname !== "/login") location.href = "/login";
    }
    return Promise.reject(err);
  },
);
