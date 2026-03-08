// After Paystack payment, redirects the browser to the app's deep link via 302.
Deno.serve((req) => {
  const url = new URL(req.url);
  const appRedirect = url.searchParams.get('redirect');

  if (!appRedirect) {
    return new Response('Missing redirect parameter', { status: 400 });
  }

  return new Response(null, {
    status: 302,
    headers: { Location: appRedirect },
  });
});
