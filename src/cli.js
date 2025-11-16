#!/usr/bin/env node

/**
 * ActivityPub Security PoC CLI
 * Command-line interface for testing ActivityPub implementations
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { readFileSync } from 'fs';
import { ActivityPubClient } from './activitypub-client.js';
import { SecurityTester } from './security-tester.js';

const program = new Command();

program
  .name('ap-security')
  .description('ActivityPub Security Testing Toolkit')
  .version('1.0.0');

/**
 * Test inbox endpoint
 */
program
  .command('test-inbox')
  .description('Send a test activity to an inbox endpoint')
  .requiredOption('-t, --target <url>', 'Target inbox URL')
  .option('-p, --payload <file>', 'JSON file containing the activity payload')
  .option('-c, --content <text>', 'Text content for a simple Note')
  .option('--actor <url>', 'Actor ID for the activity')
  .option('--type <type>', 'Activity type (default: Create)', 'Create')
  .action(async (options) => {
    console.log(chalk.blue('\n🔵 Testing inbox endpoint...\n'));

    const client = new ActivityPubClient({
      actorId: options.actor
    });

    let activity;

    if (options.payload) {
      try {
        const payloadData = readFileSync(options.payload, 'utf8');
        activity = JSON.parse(payloadData);
      } catch (error) {
        console.error(chalk.red(`Error reading payload: ${error.message}`));
        process.exit(1);
      }
    } else {
      const content = options.content || 'Test message from ActivityPub Security PoC';
      const note = client.createNote(content);
      activity = client.createActivity(options.type, note);
    }

    console.log(chalk.gray('Activity to send:'));
    console.log(JSON.stringify(activity, null, 2));
    console.log();

    const result = await client.sendToInbox(options.target, activity);

    if (result.error) {
      console.error(chalk.red(`❌ Error: ${result.error}`));
      console.error(chalk.red(`Type: ${result.type}`));
    } else {
      console.log(chalk.green(`✅ Response: ${result.status} ${result.statusText}`));
      console.log(chalk.gray('\nHeaders:'));
      console.log(result.headers);
      console.log(chalk.gray('\nBody:'));
      console.log(JSON.stringify(result.body, null, 2));
    }
  });

/**
 * Test outbox endpoint
 */
program
  .command('test-outbox')
  .description('Fetch activities from an outbox endpoint')
  .requiredOption('-t, --target <url>', 'Target outbox URL')
  .option('--page <number>', 'Page number to fetch', '1')
  .action(async (options) => {
    console.log(chalk.blue('\n🔵 Fetching outbox...\n'));

    const client = new ActivityPubClient();
    const result = await client.fetchOutbox(options.target);

    if (result.error) {
      console.error(chalk.red(`❌ Error: ${result.error}`));
    } else {
      console.log(chalk.green(`✅ Response: ${result.status} ${result.statusText}`));
      console.log(chalk.gray('\nOutbox data:'));
      console.log(JSON.stringify(result.body, null, 2));

      if (result.body && result.body.orderedItems) {
        console.log(chalk.blue(`\n📊 Total items: ${result.body.orderedItems.length}`));
      }
    }
  });

/**
 * Fetch actor profile
 */
program
  .command('fetch-actor')
  .description('Fetch an ActivityPub actor profile')
  .requiredOption('-t, --target <url>', 'Actor URL')
  .action(async (options) => {
    console.log(chalk.blue('\n🔵 Fetching actor profile...\n'));

    const client = new ActivityPubClient();
    const result = await client.fetchActor(options.target);

    if (result.error) {
      console.error(chalk.red(`❌ Error: ${result.error}`));
    } else {
      console.log(chalk.green(`✅ Response: ${result.status} ${result.statusText}`));
      console.log(chalk.gray('\nActor data:'));
      console.log(JSON.stringify(result.body, null, 2));

      if (result.body) {
        console.log(chalk.blue('\n📋 Actor Summary:'));
        console.log(`  Name: ${result.body.name || 'N/A'}`);
        console.log(`  Type: ${result.body.type || 'N/A'}`);
        console.log(`  Inbox: ${result.body.inbox || 'N/A'}`);
        console.log(`  Outbox: ${result.body.outbox || 'N/A'}`);
      }
    }
  });

/**
 * Run security scan
 */
program
  .command('security-scan')
  .description('Run security tests on an ActivityPub endpoint')
  .requiredOption('-t, --target <url>', 'Target inbox URL')
  .option('--tests <types>', 'Comma-separated test types (xss,ssrf,injection,signature,authorization)', 'all')
  .option('--actor <url>', 'Actor URL (for authorization tests)')
  .option('-o, --output <file>', 'Save results to JSON file')
  .action(async (options) => {
    console.log(chalk.blue('\n🛡️  Starting security scan...\n'));

    const client = new ActivityPubClient();
    const tester = new SecurityTester(client);

    const testOptions = {
      actorUrl: options.actor
    };

    if (options.tests !== 'all') {
      testOptions.tests = options.tests.split(',').map(t => t.trim());
    }

    const results = await tester.runAllTests(options.target, testOptions);
    const summary = tester.generateReport(results);

    if (options.output) {
      const fs = await import('fs');
      fs.writeFileSync(options.output, JSON.stringify(results, null, 2));
      console.log(chalk.green(`\n💾 Results saved to: ${options.output}`));
    }

    // Exit with error code if vulnerabilities found
    if (summary.vulnerableTests > 0) {
      process.exit(1);
    }
  });

/**
 * Craft custom activity
 */
program
  .command('craft')
  .description('Craft a custom ActivityPub activity')
  .option('--type <type>', 'Activity type (Create, Update, Delete, Follow, etc.)', 'Create')
  .option('--object <objectType>', 'Object type (Note, Article, etc.)', 'Note')
  .option('--content <text>', 'Content text')
  .option('--actor <url>', 'Actor ID')
  .option('--to <url>', 'To field (recipient)')
  .option('--cc <url>', 'CC field')
  .option('-o, --output <file>', 'Save to file instead of stdout')
  .action(async (options) => {
    const client = new ActivityPubClient({
      actorId: options.actor || 'https://example.com/users/tester'
    });

    let object;
    if (options.object === 'Note') {
      object = client.createNote(options.content || 'Sample content');
    } else {
      object = {
        type: options.object,
        id: `https://example.com/objects/${crypto.randomUUID()}`,
        content: options.content || 'Sample content'
      };
    }

    const additionalProps = {};
    if (options.to) additionalProps.to = options.to;
    if (options.cc) additionalProps.cc = options.cc;

    const activity = client.createActivity(options.type, object, additionalProps);

    const output = JSON.stringify(activity, null, 2);

    if (options.output) {
      const fs = await import('fs');
      fs.writeFileSync(options.output, output);
      console.log(chalk.green(`✅ Activity saved to: ${options.output}`));
    } else {
      console.log(output);
    }
  });

/**
 * Start mock server
 */
program
  .command('mock-server')
  .description('Start a mock ActivityPub server for testing')
  .option('-p, --port <port>', 'Port to listen on', '3000')
  .option('--host <host>', 'Host to bind to', 'localhost')
  .action(async (options) => {
    console.log(chalk.blue(`\n🚀 Starting mock server on ${options.host}:${options.port}...\n`));
    
    // Dynamic import of mock server
    const { startMockServer } = await import('./mock-server.js');
    await startMockServer(options.port, options.host);
  });

/**
 * Interactive mode
 */
program
  .command('interactive')
  .description('Start interactive testing mode')
  .action(async () => {
    console.log(chalk.blue('\n🎯 Interactive mode - Coming soon!\n'));
    console.log('This will provide an interactive prompt for testing ActivityPub endpoints.');
  });

program.parse();
