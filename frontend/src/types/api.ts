export interface HealthResponse {
  status: 'ok';
  database: 'connected';
}
export interface ApiErrorBody {
  statusCode: number;
  message: string | string[];
}

export interface ApiResponse<T> {
  data: T;
  message: string;
}
