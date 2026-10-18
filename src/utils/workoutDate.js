const toValidDate = (value) => {
  try {
    const candidate = typeof value?.toDate === 'function' ? value.toDate() : value;
    if (!(candidate instanceof Date) && typeof candidate !== 'number' && typeof candidate !== 'string') return null;
    const date = candidate instanceof Date ? candidate : new Date(candidate);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
};

export const getWorkoutDate = (data, fallback = new Date()) => {
  return toValidDate(data?.date) || toValidDate(data?.createdAt) || toValidDate(fallback) || new Date();
};
