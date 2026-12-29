import { createHmac, timingSafeEqual } from 'node:crypto';

function decodeBase64(value) {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('Invalid Canvas signed request');
  }

  const decoded = Buffer.from(value, 'base64');
  if (decoded.toString('base64') !== value) {
    throw new Error('Invalid Canvas signed request');
  }
  return decoded;
}

export function verifySignedRequest(signedRequest, consumerSecret) {
  if (typeof signedRequest !== 'string' || typeof consumerSecret !== 'string' || !consumerSecret) {
    throw new Error('Invalid Canvas signed request');
  }

  const parts = signedRequest.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error('Invalid Canvas signed request');
  }

  const [signatureBase64, payloadBase64] = parts;
  const signature = decodeBase64(signatureBase64);
  const expected = createHmac('sha256', consumerSecret).update(payloadBase64, 'utf8').digest();
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    throw new Error('Invalid Canvas signed request');
  }

  const payload = JSON.parse(decodeBase64(payloadBase64).toString('utf8'));
  if (!payload || typeof payload !== 'object' || !payload.context || typeof payload.context !== 'object') {
    throw new Error('Invalid Canvas signed request');
  }
  return payload;
}
