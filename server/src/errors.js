// API errors: { error: { code, message } } with Russian messages (ARCHITECTURE.md §5).
export class ApiError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} code machine-readable, snake_case
   * @param {string} message Russian, says what happened and what to do
   */
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const errors = {
  unauthorized: () => new ApiError(401, 'unauthorized', 'Нужно войти в аккаунт.'),
  badCredentials: () => new ApiError(401, 'invalid_credentials', 'Неверная почта или пароль.'),
  wrongPassword: () => new ApiError(403, 'wrong_password', 'Неверный пароль.'),
  notFound: (message = 'Не найдено.') => new ApiError(404, 'not_found', message),
  invalid: (message) => new ApiError(400, 'invalid_request', message),
};

const STATUS_MESSAGES = {
  400: ['invalid_request', 'Некорректный запрос.'],
  401: ['unauthorized', 'Нужно войти в аккаунт.'],
  403: ['forbidden', 'Доступ запрещён.'],
  404: ['not_found', 'Не найдено.'],
  405: ['method_not_allowed', 'Метод не поддерживается.'],
  413: ['payload_too_large', 'Слишком большой запрос. Отправь данные частями.'],
  415: ['unsupported_media_type', 'Тело запроса должно быть в формате JSON.'],
  429: ['rate_limited', 'Слишком много запросов. Подожди минуту и попробуй снова.'],
  503: ['unavailable', 'Сервис временно недоступен. Попробуй позже.'],
};

/** Maps any thrown error to [status, body]. Never leaks internals for 5xx. */
export function toErrorResponse(err) {
  if (err instanceof ApiError) return [err.statusCode, { error: { code: err.code, message: err.message } }];
  if (err.validation) {
    const first = err.validation[0];
    const where = first?.instancePath || first?.params?.missingProperty || '';
    const detail = where ? ` Проверь поле ${String(where).replace(/^\//, '').replace(/\//g, '.')}.` : '';
    return [400, { error: { code: 'invalid_request', message: `Некорректные данные в запросе.${detail}` } }];
  }
  const status = Number(err.statusCode) || 500;
  if (status >= 400 && status < 500) {
    const [code, message] = STATUS_MESSAGES[status] ?? ['bad_request', 'Некорректный запрос.'];
    if (err.code === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
      return [400, { error: { code: 'invalid_request', message: 'Пустое тело запроса. Отправь JSON или убери заголовок Content-Type.' } }];
    }
    if (err.code === 'FST_ERR_CTP_INVALID_JSON_BODY' || err instanceof SyntaxError) {
      return [400, { error: { code: 'invalid_json', message: 'Тело запроса — некорректный JSON.' } }];
    }
    return [status, { error: { code, message } }];
  }
  // statement_timeout / lock_timeout / too many connections: the database is overloaded, not broken.
  if (status === 503 || ['57014', '55P03', '53300'].includes(err.code)) {
    return [503, { error: { code: 'unavailable', message: STATUS_MESSAGES[503][1] } }];
  }
  return [500, { error: { code: 'internal', message: 'Ошибка на сервере. Попробуй ещё раз позже.' } }];
}
