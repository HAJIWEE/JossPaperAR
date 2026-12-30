/** metro.config.js — Expo Metro config with the Sentry bundle serializer (SCRUM-298). */

const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

module.exports = config;
