// The body of a request of a page. A page can send a wrong body: a route
// then answers 400 with a fixed text, not a fault of the server.

/** The value of a JSON text, or an error for a text that is not JSON. */
export function jsonOf(
  text: string,
): { error?: undefined; value: unknown } | { error: "not-json" } {
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    // `JSON.parse` throws only for a text that is not JSON.
    if (error instanceof SyntaxError) {
      return { error: "not-json" };
    }
    throw error;
  }
}
