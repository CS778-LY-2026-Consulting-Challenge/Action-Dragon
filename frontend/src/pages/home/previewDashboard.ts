import jaddiOffshootImage from './preview-images/jaddi-offshoot.jpg?inline';
import chainLightningImage from './preview-images/chain-lightning.jpg?inline';
import borosReckonerImage from './preview-images/boros-reckoner.jpg?inline';
import auroralProcessionImage from './preview-images/auroral-procession.jpg?inline';
import brainstormImage from './preview-images/brainstorm.jpg?inline';
import type { Dashboard } from '../../types/personal';

// Thumbnails are from the five matching Scryfall entries in backend/prisma/samples/catalog-20.ndjson.
// Collection activity and the profile are illustrative.
export const previewDashboard: Dashboard = {
  user: {
    id: 'preview',
    displayName: 'River',
    avatarUrl: null,
  },
  totalCards: 128,
  openRequests: 3,
  recentItems: [
    {
      id: 'sample-0',
      cardName: 'Brainstorm',
      imageUrl: brainstormImage,
      quantity: 2,
      createdAt: '2026-12-03T04:25:00Z',
    },
    {
      id: 'sample-1',
      cardName: 'Auroral Procession',
      imageUrl: auroralProcessionImage,
      quantity: 1,
      createdAt: '2026-12-02T09:40:00Z',
    },
    {
      id: 'sample-2',
      cardName: 'Boros Reckoner',
      imageUrl: borosReckonerImage,
      quantity: 3,
      createdAt: '2026-12-02T07:15:00Z',
    },
    {
      id: 'sample-3',
      cardName: 'Chain Lightning',
      imageUrl: chainLightningImage,
      quantity: 1,
      createdAt: '2026-12-01T06:20:00Z',
    },
    {
      id: 'sample-4',
      cardName: 'Jaddi Offshoot',
      imageUrl: jaddiOffshootImage,
      quantity: 2,
      createdAt: '2026-12-01T04:05:00Z',
    },
  ],
};
