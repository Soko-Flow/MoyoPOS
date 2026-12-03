export const API_URL = (
  process.env.SOKOFLOW_API_URL || "http://localhost:4000"
).replace(/\/+$/, "");
