/**
 * Mock ActivityPub Server
 * Simulates an ActivityPub server for testing purposes
 */

import http from 'http';
import { URL } from 'url';
import crypto from 'crypto';
import chalk from 'chalk';

class MockActivityPubServer {
  constructor(options = {}) {
    this.host = options.host || 'localhost';
    this.port = options.port || 3000;
    this.baseUrl = `http://${this.host}:${this.port}`;
    this.activities = [];
    this.users = this.createMockUsers();
  }

  /**
   * Create mock user database
   */
  createMockUsers() {
    return {
      alice: {
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/security/v1'
        ],
        id: `${this.baseUrl}/users/alice`,
        type: 'Person',
        preferredUsername: 'alice',
        name: 'Alice Test',
        summary: 'Mock ActivityPub user for testing',
        inbox: `${this.baseUrl}/users/alice/inbox`,
        outbox: `${this.baseUrl}/users/alice/outbox`,
        followers: `${this.baseUrl}/users/alice/followers`,
        following: `${this.baseUrl}/users/alice/following`,
        publicKey: {
          id: `${this.baseUrl}/users/alice#main-key`,
          owner: `${this.baseUrl}/users/alice`,
          publicKeyPem: '-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...\n-----END PUBLIC KEY-----'
        },
        endpoints: {
          sharedInbox: `${this.baseUrl}/inbox`
        }
      },
      bob: {
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/security/v1'
        ],
        id: `${this.baseUrl}/users/bob`,
        type: 'Person',
        preferredUsername: 'bob',
        name: 'Bob Test',
        summary: 'Another mock ActivityPub user',
        inbox: `${this.baseUrl}/users/bob/inbox`,
        outbox: `${this.baseUrl}/users/bob/outbox`,
        followers: `${this.baseUrl}/users/bob/followers`,
        following: `${this.baseUrl}/users/bob/following`,
        publicKey: {
          id: `${this.baseUrl}/users/bob#main-key`,
          owner: `${this.baseUrl}/users/bob`,
          publicKeyPem: '-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...\n-----END PUBLIC KEY-----'
        }
      }
    };
  }

  /**
   * Handle incoming HTTP requests
   */
  async handleRequest(req, res) {
    const url = new URL(req.url, this.baseUrl);
    const path = url.pathname;

    console.log(chalk.gray(`${req.method} ${path}`));

    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Signature');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    try {
      // Route handling
      if (path === '/.well-known/webfinger') {
        await this.handleWebFinger(req, res, url);
      } else if (path.match(/^\/users\/(\w+)$/)) {
        await this.handleActor(req, res, path);
      } else if (path.match(/^\/users\/(\w+)\/inbox$/)) {
        await this.handleInbox(req, res, path);
      } else if (path.match(/^\/users\/(\w+)\/outbox$/)) {
        await this.handleOutbox(req, res, path);
      } else if (path.match(/^\/users\/(\w+)\/followers$/)) {
        await this.handleFollowers(req, res, path);
      } else if (path.match(/^\/users\/(\w+)\/following$/)) {
        await this.handleFollowing(req, res, path);
      } else if (path === '/inbox') {
        await this.handleSharedInbox(req, res);
      } else if (path === '/') {
        await this.handleRoot(req, res);
      } else {
        this.sendNotFound(res);
      }
    } catch (error) {
      console.error(chalk.red(`Error: ${error.message}`));
      this.sendError(res, error);
    }
  }

  /**
   * Handle WebFinger requests
   */
  async handleWebFinger(req, res, url) {
    const resource = url.searchParams.get('resource');
    
    if (!resource) {
      this.sendError(res, new Error('Missing resource parameter'), 400);
      return;
    }

    // Extract username from resource (e.g., acct:alice@localhost:3000)
    const match = resource.match(/acct:(\w+)@/);
    if (!match) {
      this.sendNotFound(res);
      return;
    }

    const username = match[1];
    if (!this.users[username]) {
      this.sendNotFound(res);
      return;
    }

    const webfinger = {
      subject: resource,
      links: [
        {
          rel: 'self',
          type: 'application/activity+json',
          href: `${this.baseUrl}/users/${username}`
        }
      ]
    };

    this.sendJSON(res, webfinger, 200, 'application/jrd+json');
  }

  /**
   * Handle actor profile requests
   */
  async handleActor(req, res, path) {
    const username = path.split('/')[2];
    const user = this.users[username];

    if (!user) {
      this.sendNotFound(res);
      return;
    }

    this.sendJSON(res, user, 200, 'application/activity+json');
  }

  /**
   * Handle inbox POST requests
   */
  async handleInbox(req, res, path) {
    const username = path.split('/')[2];

    if (!this.users[username]) {
      this.sendNotFound(res);
      return;
    }

    if (req.method === 'GET') {
      // Return inbox collection
      const inbox = {
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: `${this.baseUrl}/users/${username}/inbox`,
        type: 'OrderedCollection',
        totalItems: this.activities.filter(a => a.to === username).length,
        orderedItems: this.activities.filter(a => a.to === username)
      };
      this.sendJSON(res, inbox, 200, 'application/activity+json');
      return;
    }

    if (req.method === 'POST') {
      const body = await this.readBody(req);
      let activity;

      try {
        activity = JSON.parse(body);
      } catch (error) {
        this.sendError(res, new Error('Invalid JSON'), 400);
        return;
      }

      console.log(chalk.green(`\n📥 Received activity for ${username}:`));
      console.log(JSON.stringify(activity, null, 2));

      // Validate activity
      const validation = this.validateActivity(activity);
      if (!validation.valid) {
        console.log(chalk.yellow(`⚠️  Validation warning: ${validation.message}`));
      }

      // Security checks
      const securityIssues = this.performSecurityChecks(activity);
      if (securityIssues.length > 0) {
        console.log(chalk.red(`\n🚨 Security issues detected:`));
        securityIssues.forEach(issue => {
          console.log(chalk.red(`  - ${issue}`));
        });
      }

      // Store activity
      this.activities.push({
        ...activity,
        to: username,
        receivedAt: new Date().toISOString()
      });

      res.writeHead(202);
      res.end();
      return;
    }

    this.sendError(res, new Error('Method not allowed'), 405);
  }

  /**
   * Handle outbox requests
   */
  async handleOutbox(req, res, path) {
    const username = path.split('/')[2];

    if (!this.users[username]) {
      this.sendNotFound(res);
      return;
    }

    const outbox = {
      '@context': 'https://www.w3.org/ns/activitystreams',
      id: `${this.baseUrl}/users/${username}/outbox`,
      type: 'OrderedCollection',
      totalItems: 2,
      orderedItems: [
        {
          id: `${this.baseUrl}/users/${username}/statuses/1`,
          type: 'Create',
          actor: `${this.baseUrl}/users/${username}`,
          published: new Date().toISOString(),
          to: ['https://www.w3.org/ns/activitystreams#Public'],
          object: {
            id: `${this.baseUrl}/users/${username}/statuses/1`,
            type: 'Note',
            content: 'Hello from the mock server!',
            attributedTo: `${this.baseUrl}/users/${username}`
          }
        },
        {
          id: `${this.baseUrl}/users/${username}/statuses/2`,
          type: 'Create',
          actor: `${this.baseUrl}/users/${username}`,
          published: new Date().toISOString(),
          to: ['https://www.w3.org/ns/activitystreams#Public'],
          object: {
            id: `${this.baseUrl}/users/${username}/statuses/2`,
            type: 'Note',
            content: 'This is a test message for ActivityPub security testing.',
            attributedTo: `${this.baseUrl}/users/${username}`
          }
        }
      ]
    };

    this.sendJSON(res, outbox, 200, 'application/activity+json');
  }

  /**
   * Handle followers collection
   */
  async handleFollowers(req, res, path) {
    const username = path.split('/')[2];

    if (!this.users[username]) {
      this.sendNotFound(res);
      return;
    }

    const followers = {
      '@context': 'https://www.w3.org/ns/activitystreams',
      id: `${this.baseUrl}/users/${username}/followers`,
      type: 'OrderedCollection',
      totalItems: 0,
      orderedItems: []
    };

    this.sendJSON(res, followers, 200, 'application/activity+json');
  }

  /**
   * Handle following collection
   */
  async handleFollowing(req, res, path) {
    const username = path.split('/')[2];

    if (!this.users[username]) {
      this.sendNotFound(res);
      return;
    }

    const following = {
      '@context': 'https://www.w3.org/ns/activitystreams',
      id: `${this.baseUrl}/users/${username}/following`,
      type: 'OrderedCollection',
      totalItems: 0,
      orderedItems: []
    };

    this.sendJSON(res, following, 200, 'application/activity+json');
  }

  /**
   * Handle shared inbox
   */
  async handleSharedInbox(req, res) {
    if (req.method === 'POST') {
      const body = await this.readBody(req);
      const activity = JSON.parse(body);

      console.log(chalk.green('\n📥 Received activity at shared inbox:'));
      console.log(JSON.stringify(activity, null, 2));

      this.activities.push(activity);

      res.writeHead(202);
      res.end();
      return;
    }

    this.sendError(res, new Error('Method not allowed'), 405);
  }

  /**
   * Handle root path
   */
  async handleRoot(req, res) {
    const info = {
      name: 'Mock ActivityPub Server',
      version: '1.0.0',
      users: Object.keys(this.users).map(username => ({
        username,
        actor: `${this.baseUrl}/users/${username}`,
        inbox: `${this.baseUrl}/users/${username}/inbox`,
        outbox: `${this.baseUrl}/users/${username}/outbox`
      })),
      endpoints: {
        sharedInbox: `${this.baseUrl}/inbox`,
        webfinger: `${this.baseUrl}/.well-known/webfinger`
      }
    };

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(info, null, 2));
  }

  /**
   * Validate ActivityPub activity
   */
  validateActivity(activity) {
    if (!activity.type) {
      return { valid: false, message: 'Missing type field' };
    }

    if (!activity['@context']) {
      return { valid: false, message: 'Missing @context' };
    }

    if (!activity.actor) {
      return { valid: false, message: 'Missing actor field' };
    }

    return { valid: true };
  }

  /**
   * Perform security checks on activity
   */
  performSecurityChecks(activity) {
    const issues = [];

    // Check for XSS patterns
    const xssPatterns = [/<script/i, /javascript:/i, /onerror=/i, /onload=/i];
    const checkForXSS = (obj) => {
      for (const value of Object.values(obj)) {
        if (typeof value === 'string') {
          for (const pattern of xssPatterns) {
            if (pattern.test(value)) {
              issues.push(`Potential XSS detected: ${value.substring(0, 50)}`);
            }
          }
        } else if (typeof value === 'object' && value !== null) {
          checkForXSS(value);
        }
      }
    };
    checkForXSS(activity);

    // Check for SSRF attempts
    const ssrfPatterns = [
      /localhost/i,
      /127\.0\.0\.1/,
      /169\.254\./,
      /file:\/\//i,
      /0\.0\.0\.0/
    ];

    const checkForSSRF = (obj) => {
      for (const value of Object.values(obj)) {
        if (typeof value === 'string') {
          for (const pattern of ssrfPatterns) {
            if (pattern.test(value)) {
              issues.push(`Potential SSRF detected: ${value}`);
            }
          }
        } else if (typeof value === 'object' && value !== null) {
          checkForSSRF(value);
        }
      }
    };
    checkForSSRF(activity);

    // Check for prototype pollution
    if (activity['__proto__'] || activity.constructor?.prototype) {
      issues.push('Prototype pollution attempt detected');
    }

    // Check for SQL injection patterns
    const sqlPatterns = [/'; DROP/i, /UNION SELECT/i, /' OR '1'='1/i];
    const checkContent = JSON.stringify(activity);
    for (const pattern of sqlPatterns) {
      if (pattern.test(checkContent)) {
        issues.push('Potential SQL injection pattern detected');
      }
    }

    return issues;
  }

  /**
   * Read request body
   */
  readBody(req) {
    return new Promise((resolve, reject) => {
      let body = '';
      req.on('data', chunk => {
        body += chunk.toString();
      });
      req.on('end', () => {
        resolve(body);
      });
      req.on('error', reject);
    });
  }

  /**
   * Send JSON response
   */
  sendJSON(res, data, status = 200, contentType = 'application/activity+json') {
    res.writeHead(status, {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify(data, null, 2));
  }

  /**
   * Send error response
   */
  sendError(res, error, status = 500) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: error.message }));
  }

  /**
   * Send 404 response
   */
  sendNotFound(res) {
    this.sendError(res, new Error('Not found'), 404);
  }

  /**
   * Start the server
   */
  start() {
    const server = http.createServer((req, res) => this.handleRequest(req, res));

    server.listen(this.port, this.host, () => {
      console.log(chalk.green(`\n✅ Mock ActivityPub server running!`));
      console.log(chalk.blue(`\n🌐 Base URL: ${this.baseUrl}`));
      console.log(chalk.gray('\nAvailable users:'));
      
      Object.keys(this.users).forEach(username => {
        console.log(chalk.cyan(`  - ${username}`));
        console.log(chalk.gray(`    Actor: ${this.baseUrl}/users/${username}`));
        console.log(chalk.gray(`    Inbox: ${this.baseUrl}/users/${username}/inbox`));
        console.log(chalk.gray(`    Outbox: ${this.baseUrl}/users/${username}/outbox`));
      });

      console.log(chalk.gray('\nEndpoints:'));
      console.log(chalk.gray(`  - WebFinger: ${this.baseUrl}/.well-known/webfinger?resource=acct:alice@${this.host}`));
      console.log(chalk.gray(`  - Shared Inbox: ${this.baseUrl}/inbox`));
      console.log(chalk.blue('\n📡 Waiting for requests...\n'));
    });

    return server;
  }
}

/**
 * Start the mock server
 */
export function startMockServer(port = 3000, host = 'localhost') {
  const server = new MockActivityPubServer({ port, host });
  return server.start();
}

// If run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  startMockServer();
}

export default MockActivityPubServer;
