/**
 * ActivityPub Client Library
 * Handles HTTP signatures, JSON-LD, and ActivityPub protocol interactions
 */

import crypto from 'crypto';
import fetch from 'node-fetch';

export class ActivityPubClient {
  constructor(options = {}) {
    this.userAgent = options.userAgent || 'ActivityPub-Security-PoC/1.0';
    this.timeout = options.timeout || 10000;
    this.privateKey = options.privateKey || null;
    this.publicKey = options.publicKey || null;
    this.actorId = options.actorId || null;
  }

  /**
   * Send an activity to an inbox
   */
  async sendToInbox(inboxUrl, activity, options = {}) {
    const headers = {
      'Content-Type': 'application/activity+json',
      'User-Agent': this.userAgent,
      ...options.headers
    };

    // Sign the request if we have a private key
    if (this.privateKey && this.actorId) {
      const signature = this.signRequest('POST', inboxUrl, activity);
      headers['Signature'] = signature;
    }

    try {
      const response = await fetch(inboxUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(activity),
        timeout: this.timeout
      });

      return {
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        body: await this.safeParseResponse(response)
      };
    } catch (error) {
      return {
        error: error.message,
        type: error.type || 'NetworkError'
      };
    }
  }

  /**
   * Fetch from an outbox
   */
  async fetchOutbox(outboxUrl, options = {}) {
    const headers = {
      'Accept': 'application/activity+json',
      'User-Agent': this.userAgent,
      ...options.headers
    };

    try {
      const response = await fetch(outboxUrl, {
        method: 'GET',
        headers,
        timeout: this.timeout
      });

      return {
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        body: await this.safeParseResponse(response)
      };
    } catch (error) {
      return {
        error: error.message,
        type: error.type || 'NetworkError'
      };
    }
  }

  /**
   * Fetch an actor profile
   */
  async fetchActor(actorUrl, options = {}) {
    const headers = {
      'Accept': 'application/activity+json',
      'User-Agent': this.userAgent,
      ...options.headers
    };

    try {
      const response = await fetch(actorUrl, {
        method: 'GET',
        headers,
        timeout: this.timeout
      });

      return {
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        body: await this.safeParseResponse(response)
      };
    } catch (error) {
      return {
        error: error.message,
        type: error.type || 'NetworkError'
      };
    }
  }

  /**
   * Sign a request using HTTP Signatures
   */
  signRequest(method, url, body) {
    if (!this.privateKey) {
      throw new Error('Private key required for signing');
    }

    const urlObj = new URL(url);
    const date = new Date().toUTCString();
    const digest = this.createDigest(JSON.stringify(body));

    const signatureString = `(request-target): ${method.toLowerCase()} ${urlObj.pathname}\nhost: ${urlObj.host}\ndate: ${date}\ndigest: ${digest}`;

    const signer = crypto.createSign('sha256');
    signer.update(signatureString);
    signer.end();

    const signature = signer.sign(this.privateKey, 'base64');

    return `keyId="${this.actorId}#main-key",headers="(request-target) host date digest",signature="${signature}"`;
  }

  /**
   * Create SHA-256 digest
   */
  createDigest(body) {
    const hash = crypto.createHash('sha256').update(body).digest('base64');
    return `SHA-256=${hash}`;
  }

  /**
   * Safely parse response
   */
  async safeParseResponse(response) {
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      return text;
    }
  }

  /**
   * Create a basic ActivityPub activity
   */
  createActivity(type, object, additionalProps = {}) {
    return {
      '@context': 'https://www.w3.org/ns/activitystreams',
      type,
      id: `https://example.com/activities/${crypto.randomUUID()}`,
      actor: this.actorId || 'https://example.com/users/tester',
      object,
      published: new Date().toISOString(),
      ...additionalProps
    };
  }

  /**
   * Create a Note object
   */
  createNote(content, additionalProps = {}) {
    return {
      type: 'Note',
      id: `https://example.com/notes/${crypto.randomUUID()}`,
      content,
      published: new Date().toISOString(),
      attributedTo: this.actorId || 'https://example.com/users/tester',
      ...additionalProps
    };
  }
}

export default ActivityPubClient;
