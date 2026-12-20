import { supabase } from '../config/database.js';
import { fetchPlayers } from './scraperService.js';
import { archiveTheWeek } from './archiveService.js';
import { sendTelegramMessage } from './telegramService.js';
import { logErrorToDb } from './errorLogService.js';

let isRunning = false;
let isArchiving = false;

export function getMonitoringStatus() {
  return {
    running: isRunning,
    archiving: isArchiving
  };
}

export async function startMonitoring() {
  if (isRunning || isArchiving) return;

  isRunning = true;

  try {
    const { players, totalKills } = await fetchPlayers();

    const { data: log, error: logErr } = await supabase
      .from('system_log')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (logErr) throw logErr;

    if (!log) {
      const { error } = await supabase
        .from('system_log')
        .upsert({
          id: 1,
          total_kills_sum: totalKills,
          suspicious_flag: false,
          last_good_snapshot: players
        });

      if (error) throw error;

      return;
    }

    const isReset =
      log.total_kills_sum > 2000 &&
      totalKills < (log.total_kills_sum * 0.30);

    if (isReset) {
      if (!log.suspicious_flag) {
        const { error } = await supabase
          .from('system_log')
          .update({
            suspicious_flag: true
          })
          .eq('id', 1);

        if (error) throw error;

        console.log(
          '⚠️ Sıfırlama algılandı, teyit bekleniyor...'
        );

        return;
      }

      const lastGoodSnapshot = log.last_good_snapshot;

      if (lastGoodSnapshot == null) {
        throw new Error(
          'Sıfırlama öncesi Top15 henüz kaydedilmemiş.'
        );
      }

      const { data: claimed, error } = await supabase
        .from('system_log')
        .update({
          suspicious_flag: false
        })
        .eq('id', 1)
        .eq('suspicious_flag', true)
        .eq('total_kills_sum', log.total_kills_sum)
        .select('id')
        .maybeSingle();

      if (error) throw error;
      if (!claimed) return;

      isArchiving = true;

      console.log(
        '🛡️ Sıfırlama onaylandı. Arşivleme başlıyor...'
      );

      if (lastGoodSnapshot.length >= 5) {
        await archiveTheWeek(
          lastGoodSnapshot,
          log.total_kills_sum,
          totalKills
        );
      }

      return;
    }

    const { error: upsertErr } = await supabase
      .from('players')
      .upsert(players, {
        onConflict: 'nick'
      });

    if (upsertErr) {
      console.error(
        '❌ Upsert Hatası:',
        upsertErr.message
      );

      await sendTelegramMessage(
        `🚨 PLAYER UPSERT HATASI\n\n${upsertErr.message}`
      );
    }

    const { error: systemErr } = await supabase
      .from('system_log')
      .upsert({
        id: 1,
        total_kills_sum: totalKills,
        last_fetch: new Date(),
        suspicious_flag: false,
        last_good_snapshot: players
      });

    if (systemErr) throw systemErr;

    console.log(
      `✅ Güncellendi. Oyuncu: ${players.length}, Toplam Kill: ${totalKills}`
    );

  } catch (err) {
    await logErrorToDb('MONITOR', err);
  } finally {
    isArchiving = false;
    isRunning = false;
  }
}