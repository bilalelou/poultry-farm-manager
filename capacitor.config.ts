import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dajajati.app',
  appName: 'دجاجتي',
  webDir: 'public',
  server: {
    url: 'http://95.81.76.133',
    cleartext: true,
    errorPath: 'offline.html',
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#f8fafc',
  },
};

export default config;
