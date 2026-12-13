// SPDX-License-Identifier: MIT
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['bench/**/*.bench.ts'], environment: 'node' } });
