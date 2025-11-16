/**
 * Security Testing Module
 * Contains various security test scenarios for ActivityPub implementations
 */

import crypto from 'crypto';

export class SecurityTester {
  constructor(client) {
    this.client = client;
    this.results = [];
  }

  /**
   * Run XSS tests on inbox endpoint
   */
  async testXSS(inboxUrl) {
    console.log('\n🔍 Testing XSS vulnerabilities...');
    
    const xssPayloads = [
      '<script>alert("XSS")</script>',
      '<img src=x onerror=alert("XSS")>',
      'javascript:alert("XSS")',
      '<svg/onload=alert("XSS")>',
      '"><script>alert(String.fromCharCode(88,83,83))</script>',
      '<iframe src="javascript:alert(\'XSS\')">',
      '<body onload=alert("XSS")>'
    ];

    const results = [];

    for (const payload of xssPayloads) {
      const note = this.client.createNote(payload);
      const activity = this.client.createActivity('Create', note);

      const result = await this.client.sendToInbox(inboxUrl, activity);
      
      results.push({
        test: 'XSS',
        payload: payload.substring(0, 50),
        status: result.status,
        vulnerable: result.status === 200 || result.status === 202,
        response: result.statusText
      });
    }

    return results;
  }

  /**
   * Test SSRF vulnerabilities via malicious URLs
   */
  async testSSRF(inboxUrl) {
    console.log('\n🔍 Testing SSRF vulnerabilities...');
    
    const ssrfTargets = [
      'http://localhost:8080',
      'http://127.0.0.1:6379',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]:8080',
      'file:///etc/passwd',
      'http://0.0.0.0:3000'
    ];

    const results = [];

    for (const target of ssrfTargets) {
      const maliciousObject = {
        type: 'Note',
        id: target,
        url: target,
        content: 'Test content',
        image: {
          type: 'Image',
          url: target
        }
      };

      const activity = this.client.createActivity('Create', maliciousObject);
      const result = await this.client.sendToInbox(inboxUrl, activity);

      results.push({
        test: 'SSRF',
        target,
        status: result.status,
        vulnerable: result.status === 200 || result.status === 202,
        response: result.statusText
      });
    }

    return results;
  }

  /**
   * Test object type confusion/injection
   */
  async testObjectInjection(inboxUrl) {
    console.log('\n🔍 Testing object injection vulnerabilities...');
    
    const results = [];

    // Test 1: Malformed type
    const malformedType = this.client.createActivity('Create', {
      type: ['Note', 'Delete'],
      content: 'Type confusion test'
    });

    let result = await this.client.sendToInbox(inboxUrl, malformedType);
    results.push({
      test: 'Type Confusion',
      payload: 'Multiple types',
      status: result.status,
      vulnerable: result.status === 200 || result.status === 202
    });

    // Test 2: Missing required fields
    const missingFields = this.client.createActivity('Create', {
      type: 'Note'
      // Missing content, attributedTo, etc.
    });

    result = await this.client.sendToInbox(inboxUrl, missingFields);
    results.push({
      test: 'Missing Fields',
      payload: 'No required fields',
      status: result.status,
      vulnerable: result.status === 200 || result.status === 202
    });

    // Test 3: Prototype pollution attempt
    const prototypePollution = this.client.createActivity('Create', {
      type: 'Note',
      content: 'Test',
      '__proto__': { isAdmin: true },
      'constructor': { prototype: { isAdmin: true } }
    });

    result = await this.client.sendToInbox(inboxUrl, prototypePollution);
    results.push({
      test: 'Prototype Pollution',
      payload: '__proto__ injection',
      status: result.status,
      vulnerable: result.status === 200 || result.status === 202
    });

    return results;
  }

  /**
   * Test signature verification bypass
   */
  async testSignatureBypass(inboxUrl) {
    console.log('\n🔍 Testing signature bypass vulnerabilities...');
    
    const results = [];

    // Test 1: No signature
    const note = this.client.createNote('Unsigned message test');
    const activity = this.client.createActivity('Create', note);
    
    let result = await this.client.sendToInbox(inboxUrl, activity);
    results.push({
      test: 'No Signature',
      payload: 'Missing HTTP signature',
      status: result.status,
      vulnerable: result.status === 200 || result.status === 202,
      notes: 'Server should reject unsigned requests'
    });

    // Test 2: Invalid signature
    result = await this.client.sendToInbox(inboxUrl, activity, {
      headers: {
        'Signature': 'keyId="fake",signature="invalidsignature"'
      }
    });
    results.push({
      test: 'Invalid Signature',
      payload: 'Malformed signature',
      status: result.status,
      vulnerable: result.status === 200 || result.status === 202,
      notes: 'Server should reject invalid signatures'
    });

    return results;
  }

  /**
   * Test authorization and access control
   */
  async testAuthorization(actorUrl, inboxUrl) {
    console.log('\n🔍 Testing authorization vulnerabilities...');
    
    const results = [];

    // Test 1: Impersonation attempt
    const impersonationNote = this.client.createNote('Impersonation test', {
      attributedTo: actorUrl // Pretend to be someone else
    });
    const impersonationActivity = this.client.createActivity('Create', impersonationNote, {
      actor: actorUrl // Wrong actor
    });

    let result = await this.client.sendToInbox(inboxUrl, impersonationActivity);
    results.push({
      test: 'Actor Impersonation',
      payload: 'Mismatched actor',
      status: result.status,
      vulnerable: result.status === 200 || result.status === 202,
      notes: 'Server should validate actor matches signature'
    });

    // Test 2: Unauthorized Delete
    const deleteActivity = {
      '@context': 'https://www.w3.org/ns/activitystreams',
      type: 'Delete',
      actor: 'https://attacker.example/users/evil',
      object: actorUrl + '/statuses/1' // Try to delete someone else's post
    };

    result = await this.client.sendToInbox(inboxUrl, deleteActivity);
    results.push({
      test: 'Unauthorized Delete',
      payload: 'Delete others content',
      status: result.status,
      vulnerable: result.status === 200 || result.status === 202,
      notes: 'Server should verify ownership'
    });

    return results;
  }

  /**
   * Test for injection in various fields
   */
  async testInjection(inboxUrl) {
    console.log('\n🔍 Testing injection vulnerabilities...');
    
    const results = [];

    // SQL Injection patterns
    const sqlPayloads = [
      "'; DROP TABLE users--",
      "' OR '1'='1",
      "admin'--",
      "' UNION SELECT NULL--"
    ];

    for (const payload of sqlPayloads) {
      const note = this.client.createNote(payload, {
        name: payload,
        summary: payload
      });
      const activity = this.client.createActivity('Create', note);

      const result = await this.client.sendToInbox(inboxUrl, activity);
      results.push({
        test: 'SQL Injection',
        payload: payload.substring(0, 30),
        status: result.status,
        vulnerable: result.error && result.error.includes('SQL')
      });
    }

    // Command Injection
    const cmdPayloads = [
      '; ls -la',
      '| whoami',
      '`id`',
      '$(uname -a)'
    ];

    for (const payload of cmdPayloads) {
      const note = this.client.createNote(payload);
      const activity = this.client.createActivity('Create', note);

      const result = await this.client.sendToInbox(inboxUrl, activity);
      results.push({
        test: 'Command Injection',
        payload: payload,
        status: result.status,
        vulnerable: result.status === 200 || result.status === 202
      });
    }

    return results;
  }

  /**
   * Run all security tests
   */
  async runAllTests(targetUrl, options = {}) {
    console.log(`\n🛡️  Starting security tests on: ${targetUrl}\n`);
    
    const allResults = {
      target: targetUrl,
      timestamp: new Date().toISOString(),
      tests: {}
    };

    if (!options.tests || options.tests.includes('xss')) {
      allResults.tests.xss = await this.testXSS(targetUrl);
    }

    if (!options.tests || options.tests.includes('ssrf')) {
      allResults.tests.ssrf = await this.testSSRF(targetUrl);
    }

    if (!options.tests || options.tests.includes('injection')) {
      allResults.tests.objectInjection = await this.testObjectInjection(targetUrl);
      allResults.tests.injection = await this.testInjection(targetUrl);
    }

    if (!options.tests || options.tests.includes('signature')) {
      allResults.tests.signature = await this.testSignatureBypass(targetUrl);
    }

    if (!options.tests || options.tests.includes('authorization')) {
      const actorUrl = options.actorUrl || targetUrl.replace('/inbox', '');
      allResults.tests.authorization = await this.testAuthorization(actorUrl, targetUrl);
    }

    return allResults;
  }

  /**
   * Generate a report from test results
   */
  generateReport(results) {
    console.log('\n' + '='.repeat(60));
    console.log('SECURITY TEST REPORT');
    console.log('='.repeat(60));
    console.log(`Target: ${results.target}`);
    console.log(`Timestamp: ${results.timestamp}`);
    console.log('='.repeat(60));

    let totalTests = 0;
    let vulnerableTests = 0;

    for (const [category, tests] of Object.entries(results.tests)) {
      console.log(`\n${category.toUpperCase()}:`);
      console.log('-'.repeat(60));

      for (const test of tests) {
        totalTests++;
        const status = test.vulnerable ? '❌ VULNERABLE' : '✅ SAFE';
        console.log(`${status} - ${test.test}: ${test.payload || test.target || ''}`);
        
        if (test.notes) {
          console.log(`  Note: ${test.notes}`);
        }

        if (test.vulnerable) {
          vulnerableTests++;
        }
      }
    }

    console.log('\n' + '='.repeat(60));
    console.log(`SUMMARY: ${vulnerableTests}/${totalTests} potential vulnerabilities found`);
    console.log('='.repeat(60) + '\n');

    return {
      totalTests,
      vulnerableTests,
      safeTests: totalTests - vulnerableTests
    };
  }
}

export default SecurityTester;
