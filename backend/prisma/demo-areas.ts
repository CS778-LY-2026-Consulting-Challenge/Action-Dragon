import { PrismaClient } from '@prisma/client';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

/**
 * Real Auckland areas for the two trade demo accounts, so the recorded demo
 * shows a suburb name and a distance band instead of the fixture area.
 * Coordinates are approximate suburb centres, about 1.4 km apart
 *
 * 给两个交易演示账号放进奥克兰真实的区域，录屏里显示真实地名和距离档，而不是测试区域。
 * 坐标是郊区的大致中心，相距约 1.4 km，
 */
const DEMO_AREAS = [
  { name: 'Mount Eden', latitude: -36.88, longitude: 174.758, email: 'requester@example.invalid' },
  { name: 'Epsom', latitude: -36.888, longitude: 174.77, email: 'owner@example.invalid' },
] as const;

export async function seedDemoAreas(db: PrismaClient) {
  localDatabaseUrl();
  await db.$transaction(async (tx) => {
    for (const { name, latitude, longitude, email } of DEMO_AREAS) {
      // Reuse the area if someone already added it under the same name.
      // 如果别人已经建过同名区域，就直接用那一个。
      const area = await tx.area.upsert({
        where: { city_name: { city: 'Auckland', name } },
        create: { city: 'Auckland', name, latitude, longitude },
        update: {},
      });
      // No account with this email yet: nothing changes, no error.
      // 这个邮箱的账号还不存在时，改 0 行，不报错。
      await tx.user.updateMany({ where: { email }, data: { areaId: area.id } });
    }
  });
}
