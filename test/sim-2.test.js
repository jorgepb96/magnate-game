import test from 'node:test';
import { simulate } from '../test-support/simulate.js';

// Repartidas en cuatro archivos para que node --test las ejecute en paralelo
test('partidas simuladas 75-149', () => { simulate(75, 150); });
