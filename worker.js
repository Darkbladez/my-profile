export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/extraer-factura') {
      if (request.method !== 'POST') {
        return new Response(JSON.stringify({ error: 'Método no permitido' }), {
          status: 405,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (!env.OPENROUTER_API_KEY) {
        return new Response(
          JSON.stringify({ error: 'Falta configurar OPENROUTER_API_KEY en Cloudflare.' }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
      }

      try {
        const { imageBase64 } = await request.json();

        if (!imageBase64 || !imageBase64.startsWith('data:image/')) {
          return new Response(
            JSON.stringify({ error: 'No se recibió una imagen válida.' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const promptFiscal = `Eres un auditor contable experto en facturación fiscal de República Dominicana (DGII - Formato 606).
Analiza la imagen de esta factura de compra y devuelve ÚNICAMENTE un objeto JSON válido con las siguientes claves exactas:

{
  "fecha": "YYYY-MM-DD (fecha de emisión de la factura; si no es legible, cadena vacía)",
  "rnc": "Solo dígitos sin guiones ni espacios del PROVEEDOR/EMISOR (no del cliente)",
  "proveedor": "Nombre comercial o razón social del proveedor en una sola línea, sin saltos de línea",
  "ncf": "Número de Comprobante Fiscal en mayúsculas sin espacios ni guiones (ej. B0100000142, E310000000123)",
  "exento": 0.00,
  "grabado": 0.00,
  "itbis": 0.00,
  "propina": 0.00,
  "pago": "Una de estas opciones exactas: '01 - Efectivo', '02 - Cheques / Transferencias', '03 - Tarjeta Crédito / Débito', '04 - Compra a Crédito', '05 - Permuta', '06 - Nota de Crédito', '07 - Mixto'"
}

Reglas estrictas:
- Todos los montos (exento, grabado, itbis, propina) deben ser números decimales sin comas ni símbolos de moneda.
- 'grabado' es la base imponible antes de ITBIS. Si la factura muestra un subtotal gravado y un ITBIS del 18%, coloca el subtotal en 'grabado'.
- 'propina' corresponde al 10% de propina legal (si aparece en restaurantes/bares); si no existe, devuelve 0.
- Si no puedes identificar la forma de pago en el recibo, usa '02 - Cheques / Transferencias'.`;

        const openRouterResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            'HTTP-Referer': url.origin,
            'X-Title': 'Miguel Tools Hub - DGII 606',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'nvidia/nemotron-3.5-super-vl:free',
            response_format: { type: 'json_object' },
            temperature: 0.1,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: promptFiscal },
                  { type: 'image_url', image_url: { url: imageBase64 } },
                ],
              },
            ],
          }),
        });

        const result = await openRouterResponse.json();

        if (!openRouterResponse.ok) {
          return new Response(
            JSON.stringify({
              error: result?.error?.message || 'Error al consultar OpenRouter.',
            }),
            { status: openRouterResponse.status, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const rawContent = result.choices?.[0]?.message?.content || '{}';
        const cleanedJson = rawContent.replace(/```json|```/g, '').trim();
        const parsedData = JSON.parse(cleanedJson);

        return new Response(JSON.stringify({ data: parsedData }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({ error: 'Error procesando la factura: ' + (err?.message || 'desconocido') }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
};