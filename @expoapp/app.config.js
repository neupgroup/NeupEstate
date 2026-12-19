/* Preserve logger credentials and add the native map configuration. */
function withNativeMaps({ config }) {
  return {
    ...config,
    extra: {
      ...config.extra,
      NEUP_LOGGER_PROJECT_ID: process.env.NEUP_LOGGER_PROJECT_ID,
      NEUP_LOGGER_INGEST_KEY: process.env.NEUP_LOGGER_INGEST_KEY,
    },
    plugins: [
      ...(config.plugins ?? []),
      ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? '' }],
    ],
  };
}

module.exports = withNativeMaps;
