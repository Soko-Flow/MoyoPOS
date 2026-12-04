import axios from "axios";
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from "./constants";
import { installInterceptors } from "./interceptors";

declare module "axios" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface AxiosRequestConfig<D> {
    skipAuth?: boolean;
    _authRetried?: boolean;
    _authSession?: number;
    _retryCount?: number;
  }
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: { Accept: "application/json" },
});

installInterceptors(api);
