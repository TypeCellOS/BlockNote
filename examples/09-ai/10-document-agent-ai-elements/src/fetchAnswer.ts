/**
 * The answer of the server to a request, or `network-error` if the request
 * did not arrive: the server does not answer, or the browser is offline.
 * `fetch` then rejects with a `TypeError`. That is an expected failure of a
 * page, thus a value. Each other error goes on.
 */
export async function fetchAnswer(
  url: string,
  init?: RequestInit,
): Promise<
  { error?: undefined; response: Response } | { error: "network-error" }
> {
  try {
    return { response: await fetch(url, init) };
  } catch (error) {
    if (error instanceof TypeError) {
      return { error: "network-error" };
    }
    throw error;
  }
}
