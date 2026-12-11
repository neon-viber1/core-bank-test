if (__DEV__) {
  void import('./app/development.ts');
} else {
  void import('./app/production.ts');
}
