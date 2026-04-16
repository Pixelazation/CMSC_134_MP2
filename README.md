# mailbox - RSA-OAEP Authenticated Encryption CLI

A Node.js + TypeScript CLI application implementing authenticated encryption using RSA-OAEP (encryption) and RSA-PSS (signing) with the encrypt-then-sign scheme.

## Features

- **Hybrid Encryption**: RSA-OAEP for key exchange + AES-256-GCM for message encryption
- **Digital Signatures**: RSA-PSS with SHA-256 for message authentication
- **Two Keypairs per User**: Separate encryption and signing keypairs
- **Secure Message Storage**: Ciphertext and signatures stored separately
- **CLI Interface**: Easy-to-use command-line interface with `commander`

## Setup

### Prerequisites

- Node.js 16+ (for crypto module)
- npm

### Installation

```bash
npm install
npm run build
```

## Directory Structure

The application uses the following directory layout:

```
mailbox/
├── directory/          # Global registry (shared)
│   └── registry.json   # { username: { encPubKey, signPubKey } }
├── <username>/         # User directory
│   ├── config.json     # Private keys and directory path
│   ├── sent/           # Messages sent by this user
│   │   └── <timestamp>to<recipient>/
│   │       ├── ciphertext.bin
│   │       └── plaintext.txt
│   └── received/       # Messages received by this user
│       └── <timestamp>from<sender>/
│           ├── ciphertext.bin
│           ├── signature.bin
│           └── decrypted.txt (created after decrypt)
```

## CLI Commands

### Register a User

Create a new user with RSA-4096 keypairs:

```bash
npm start register <username>
```

This generates two 4096-bit RSA keypairs:
- **Encryption keypair**: For RSA-OAEP encryption
- **Signing keypair**: For RSA-PSS signatures

**Example:**
```bash
npm start register alice
npm start register bob
npm start register charlie
```

### Send a Message

Send an encrypted and signed message:

```bash
npm start send <from> <to> <message>
```

The message is:
1. Encrypted with the recipient's RSA-OAEP public key (using hybrid AES-256-GCM encryption)
2. Signed with the sender's RSA-PSS private key
3. Stored in both sender's `sent/` and recipient's `received/` folders

**Constraints:**
- Message must be ≤ 140 ASCII characters
- Both sender and recipient must be registered

**Example:**
```bash
npm start send alice bob "Hello Bob!"
npm start send bob charlie "Hi Charlie, message from Bob"
```

### Verify a Message

Verify the signature on a received message:

```bash
npm start verify <username> <message_folder>
```

This retrieves the sender's public signing key from the directory and verifies the signature.

**Output:**
- ✅ Signature valid
- ❌ Signature invalid — message may have been tampered with

**Example:**
```bash
# First, list received messages
ls bob/received/

# Then verify
npm start verify bob 1776332015249fromalice
```

### Decrypt a Message

Verify and decrypt a received message:

```bash
npm start decrypt <username> <message_folder>
```

This command:
1. Verifies the signature (aborts if verification fails)
2. Decrypts the message with the recipient's private key
3. Writes the plaintext to `decrypted.txt`

**Example:**
```bash
npm start decrypt bob 1776332015249fromalice
cat bob/received/1776332015249fromalice/decrypted.txt
```

## Sample Run

Here's a complete workflow showing three users:

### Step 1: Register Users

```bash
npm start register alice
npm start register bob
npm start register charlie
```

Output:
```
✅ User 'alice' registered successfully
✅ User 'bob' registered successfully
✅ User 'charlie' registered successfully
```

### Step 2: Alice Sends to Bob

```bash
npm start send alice bob "Hey Bob, this is Alice!"
```

Output:
```
✅ Message sent from 'alice' to 'bob'
```

### Step 3: Check Bob's Received Messages

```bash
ls bob/received/
```

Output:
```
1776332015249fromalice/
```

### Step 4: Bob Verifies the Signature

```bash
npm start verify bob 1776332015249fromalice
```

Output:
```
✅ Signature valid
```

### Step 5: Bob Decrypts the Message

```bash
npm start decrypt bob 1776332015249fromalice
```

Output:
```
✅ Signature valid
✅ Message decrypted successfully
```

### Step 6: Read the Decrypted Message

```bash
cat bob/received/1776332015249fromalice/decrypted.txt
```

Output:
```
Hey Bob, this is Alice!
```

### Step 7: Check Bob's Sent Messages

Bob can also see messages in his `sent/` folder:

```bash
ls bob/sent/
```

This shows messages Bob has sent to others, with both ciphertext and plaintext stored for his own reference.

## Cryptography

### Encryption

- **Algorithm**: RSA-OAEP (RSASSA-OAEP with SHA-256)
- **Key Size**: 4096 bits
- **Hybrid Approach**:
  1. Generate random AES-256 key and IV
  2. Encrypt message with AES-256-GCM
  3. Encrypt AES key with RSA-OAEP
  4. Store: encrypted AES key, IV, ciphertext, auth tag

### Signing

- **Algorithm**: RSA-PSS (RSA Probabilistic Signature Scheme) with SHA-256
- **Key Size**: 4096 bits
- **Signed Data**: The serialized ciphertext, NOT the plaintext
- **Salt Length**: 32 bytes

### Key Storage

- **Private keys**: Stored in PEM format in user's `config.json` (never shared)
- **Public keys**: Registered in global `directory/registry.json`

## Error Handling

| Error | Cause | Example |
|-------|-------|---------|
| `Message too long (max 140 characters)` | Message exceeds limit | Sending a 150-char message |
| `User '<name>' is not registered` | Recipient not found in directory | Sending to unregistered user |
| `User '<name>' has no local config — run register first` | Local config missing | No `config.json` in user directory |
| `Signature invalid — message may have been tampered with` | Signature verification failed | Modified ciphertext |
| `This message was not encrypted for '<username>'` | Decryption fails (wrong key) | Wrong user decrypting message |
| `Message folder '<path>' does not exist` | Message folder not found | Typo in message folder name |

## Project Structure

```
src/
├── index.ts          # CLI entry point with command definitions
├── crypto.ts         # Core cryptographic operations
├── keygen.ts         # Key generation and user registration
├── send.ts           # Message sending logic
└── receive.ts        # Message verification and decryption
```

## Building and Running

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Run commands
npm start register alice
npm start send alice bob "Hello"
npm start verify bob 1776332015249fromalice
npm start decrypt bob 1776332015249fromalice
```

## Security Notes

1. **Private keys are local-only**: Private keys are stored in each user's `config.json` and never transmitted
2. **Sign-then-verify**: Messages are always verified before decryption to detect tampering
3. **Hybrid encryption**: AES-256-GCM provides authenticated encryption, RSA-OAEP handles key exchange
4. **No key reuse**: Each user has separate keypairs for encryption and signing

## Implementation Details

The application uses Node.js built-in `crypto` module exclusively—no external cryptographic libraries.

### Message Format

Messages are serialized in binary format with length prefixes:

```
[keyLen(4)] [encryptedKey] [ivLen(4)] [iv] [ctLen(4)] [ciphertext] [tagLen(4)] [authTag]
```

This allows safe deserialization of variable-length encrypted data.
