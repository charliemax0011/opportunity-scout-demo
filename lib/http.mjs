const handler=(env)=>env.FETCH || globalThis.fetch;
export async function remote(env,url,options={},as='json',timeout=6500) {
  if (env.SCOUT_TELEMETRY) env.SCOUT_TELEMETRY.requests++;
  // The hosted Worker accepts manual redirects. Reject all non-success responses below.
  const response=await handler(env)(url,{...options,redirect:'manual',signal:AbortSignal.timeout(timeout)});
  const remaining=response.headers.get('x-ratelimit-remaining');
  if (env.SCOUT_TELEMETRY && remaining!==null) env.SCOUT_TELEMETRY.rateRemaining=Number(remaining);
  if (!response.ok) {
    await response.body?.cancel();
    const error=new Error('Source returned HTTP '+response.status);
    error.retryable=response.status>=500;
    error.upstreamStatus=response.status;
    throw error;
  }
  const reader=response.body?.getReader();
  if (!reader) throw new Error('Source returned an empty response.');
  const decoder=new TextDecoder();
  let body='', size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>4_000_000) throw new Error('Source response exceeded the configured size limit.');
      body+=decoder.decode(value,{stream:true});
    }
  } finally {
    await reader.cancel().catch(()=>{});
  }
  body+=decoder.decode();
  return as==='json'?JSON.parse(body):body;
}
