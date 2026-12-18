import { logica } from '@neup/logica';

// Load active locations used by the Explore destination cards.
export function listExploreLocations() {
  return logica.estate.locations.list({ status: 'active', limit: 10, offset: 0 });
}
