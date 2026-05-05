import { ConfigurationProvider, EnvironmentProvider, type Provider, ViewProvider } from '@ighx/hex';
import ApplicationProvider from '#app/providers/ApplicationProvider.js';
import MiddlewareProvider from '#app/providers/MiddlewareProvider.js';
import RouteProvider from '#app/providers/RouteProvider.js';
import ErrorProvider from '#app/providers/ErrorProvider.js';

export default [
  ApplicationProvider,
  EnvironmentProvider,
  ConfigurationProvider,
  MiddlewareProvider,
  RouteProvider,
  ViewProvider,
  ErrorProvider,
];
