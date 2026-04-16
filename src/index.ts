import { Command } from 'commander';
import path from 'path';
import { registerUser } from './keygen.js';
import { sendMessage } from './send.js';
import { verifyMessage, decryptMessageFile } from './receive.js';

const program = new Command();

// Use current working directory as base path
const basePath = process.cwd();
const directoryPath = path.join(basePath, 'directory');

program
  .name('mailbox')
  .description('RSA-OAEP authenticated encryption CLI')
  .version('1.0.0');

program
  .command('register <username>')
  .description('Register a new user with RSA-4096 keypairs')
  .action((username) => {
    try {
      registerUser(username, basePath, directoryPath);
    } catch (err) {
      if (err instanceof Error) {
        console.error(`Error: ${err.message}`);
      } else {
        console.error('Unknown error');
      }
      process.exit(1);
    }
  });

program
  .command('send <to> <message>')
  .description('Send an encrypted and signed message')
  .action((recipient, message) => {
    try {
      // Determine sender from current directory name
      const currentDir = path.basename(basePath);
      sendMessage(currentDir, recipient, message, basePath);
    } catch (err) {
      if (err instanceof Error) {
        console.error(`Error: ${err.message}`);
      } else {
        console.error('Unknown error');
      }
      process.exit(1);
    }
  });

program
  .command('verify <username> <message_folder>')
  .description('Verify the signature of a message')
  .action((username, messageFolder) => {
    try {
      const messagePath = path.join(basePath, username, 'received', messageFolder);
      const isValid = verifyMessage(username, messagePath, basePath);
      process.exit(isValid ? 0 : 1);
    } catch (err) {
      if (err instanceof Error) {
        console.error(`Error: ${err.message}`);
      } else {
        console.error('Unknown error');
      }
      process.exit(1);
    }
  });

program
  .command('decrypt <username> <message_folder>')
  .description('Verify and decrypt a message')
  .action((username, messageFolder) => {
    try {
      const messagePath = path.join(basePath, username, 'received', messageFolder);
      decryptMessageFile(username, messagePath, basePath);
    } catch (err) {
      if (err instanceof Error) {
        console.error(`Error: ${err.message}`);
      } else {
        console.error('Unknown error');
      }
      process.exit(1);
    }
  });

program.parse(process.argv);

if (!process.argv.slice(2).length) {
  program.outputHelp();
}
