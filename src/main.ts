import { createApp } from './app.ts';

const portValue = process.env.PORT ?? '3000';
const port = Number(portValue);

if (!/^\d+$/.test(portValue) || !Number.isInteger(port) || port > 65535) {
  console.error(
    `Invalid PORT value: ${JSON.stringify(portValue)}. Expected a whole number from 0 to 65535.`,
  );
  process.exitCode = 1;
} else {
  createApp().listen(port, () => {
    console.log(`Listening on http://localhost:${port}`);
  });
}
