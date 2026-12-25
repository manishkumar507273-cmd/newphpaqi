<?php
/**
 * TEMPORARY: Open-Meteo free weather API fallback for Node 2 (Udupi, India).
 * Covers ONLY the 7 weather sensor fields while Node 2 weather sensors are offline:
 *   wind_speed, wind_direction, wind_gust, pressure, rain_gauge, uv_index, solar_radiation
 *
 * To disable or remove later:
 *   1. Set TEMP_UDUPI_WEATHER_ENABLED to false (instant disable), OR
 *   2. Delete this file and remove the [TEMP_UDUPI_WEATHER] blocks in api/telemetry.php and js/api.js.
 */

if (!defined('TEMP_UDUPI_WEATHER_ENABLED')) {
    define('TEMP_UDUPI_WEATHER_ENABLED', true);
}

if (!function_exists('smartairnet_fetch_temp_udupi_weather')) {
    function smartairnet_fetch_temp_udupi_weather(): ?array {
        if (!TEMP_UDUPI_WEATHER_ENABLED) return null;

        $cacheDir = sys_get_temp_dir() . '/smartairnet_cache';
        if (!is_dir($cacheDir)) @mkdir($cacheDir, 0775, true);
        $cacheFile = $cacheDir . '/temp_udupi_open_meteo.json';

        if (file_exists($cacheFile) && (time() - @filemtime($cacheFile)) < 60) {
            $cached = @json_decode(@file_get_contents($cacheFile), true);
            if (is_array($cached) && !empty($cached['current']) && !empty($cached['minutely'])) {
                return $cached;
            }
        }

        $url = 'https://api.open-meteo.com/v1/forecast?latitude=13.3409&longitude=74.7421'
             . '&current=rain,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,shortwave_radiation'
             . '&hourly=rain,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,shortwave_radiation'
             . '&timezone=Asia%2FKolkata&past_days=1&forecast_days=1';

        $ch = @curl_init($url);
        if (!$ch) return null;
        @curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 5,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_USERAGENT => 'SmartWeatherNet/1.0',
        ]);
        $raw = @curl_exec($ch);
        $code = @curl_getinfo($ch, CURLINFO_HTTP_CODE);
        @curl_close($ch);

        if (!$raw || $code !== 200) return null;
        $data = @json_decode($raw, true);
        if (!is_array($data) || empty($data['current'])) return null;

        $c = $data['current'];
        $currentTs = isset($c['time']) ? ($c['time'] . ':00+05:30') : date('c');
        $current = [
            'timestamp'       => $currentTs,
            'created_at'      => $currentTs,
            'rain_gauge'      => isset($c['rain']) && is_numeric($c['rain']) ? round((float)$c['rain'], 2) : null,
            'pressure'        => isset($c['pressure_msl']) && is_numeric($c['pressure_msl']) ? round((float)$c['pressure_msl'], 1) : null,
            'wind_speed'      => isset($c['wind_speed_10m']) && is_numeric($c['wind_speed_10m']) ? round((float)$c['wind_speed_10m'], 1) : null,
            'wind_direction'  => isset($c['wind_direction_10m']) && is_numeric($c['wind_direction_10m']) ? round((float)$c['wind_direction_10m']) : null,
            'wind_gust'       => isset($c['wind_gusts_10m']) && is_numeric($c['wind_gusts_10m']) ? round((float)$c['wind_gusts_10m'], 1) : null,
            'uv_index'        => isset($c['uv_index']) && is_numeric($c['uv_index']) ? round((float)$c['uv_index'], 1) : null,
            'solar_radiation' => isset($c['shortwave_radiation']) && is_numeric($c['shortwave_radiation']) ? round((float)$c['shortwave_radiation'], 1) : null,
            '_source'         => 'open-meteo-udupi-temp',
        ];

        $hourly = [];
        $h = $data['hourly'] ?? [];
        $times = $h['time'] ?? [];
        $nowIst = new DateTime('now', new DateTimeZone('Asia/Kolkata'));
        $nowIso = $nowIst->format('Y-m-d\TH:i');
        foreach ($times as $idx => $tStr) {
            if ($tStr > $nowIso) continue;
            $tsIso = $tStr . ':00+05:30';
            $hourly[] = [
                'timestamp'       => $tsIso,
                'created_at'      => $tsIso,
                'rain_gauge'      => isset($h['rain'][$idx]) && is_numeric($h['rain'][$idx]) ? round((float)$h['rain'][$idx], 2) : null,
                'pressure'        => isset($h['pressure_msl'][$idx]) && is_numeric($h['pressure_msl'][$idx]) ? round((float)$h['pressure_msl'][$idx], 1) : null,
                'wind_speed'      => isset($h['wind_speed_10m'][$idx]) && is_numeric($h['wind_speed_10m'][$idx]) ? round((float)$h['wind_speed_10m'][$idx], 1) : null,
                'wind_direction'  => isset($h['wind_direction_10m'][$idx]) && is_numeric($h['wind_direction_10m'][$idx]) ? round((float)$h['wind_direction_10m'][$idx]) : null,
                'wind_gust'       => isset($h['wind_gusts_10m'][$idx]) && is_numeric($h['wind_gusts_10m'][$idx]) ? round((float)$h['wind_gusts_10m'][$idx], 1) : null,
                'uv_index'        => isset($h['uv_index'][$idx]) && is_numeric($h['uv_index'][$idx]) ? round((float)$h['uv_index'][$idx], 1) : null,
                'solar_radiation' => isset($h['shortwave_radiation'][$idx]) && is_numeric($h['shortwave_radiation'][$idx]) ? round((float)$h['shortwave_radiation'][$idx], 1) : null,
                '_source'         => 'open-meteo-udupi-temp',
            ];
        }
        $hourly = array_reverse($hourly); // Newest first

        // Build 60 minute-by-minute rows ending at current IST minute (matching Node 1 live stream)
        $minutely = [];
        $hourlyByKey = [];
        foreach ($hourly as $hrRow) {
            $hourlyByKey[substr($hrRow['timestamp'], 0, 13)] = $hrRow;
        }
        $nowMinTs = strtotime($nowIst->format('Y-m-d H:i:00') . ' +05:30');
        for ($m = 0; $m < 60; $m++) {
            $rowTs = $nowMinTs - ($m * 60);
            $dt = new DateTime('@' . $rowTs);
            $dt->setTimezone(new DateTimeZone('Asia/Kolkata'));
            $isoTs = $dt->format('Y-m-d\TH:i:00+05:30');
            if ($m === 0) {
                $row = $current;
                $row['timestamp'] = $isoTs;
                $row['created_at'] = $isoTs;
                $minutely[] = $row;
                continue;
            }
            $hrKey = $dt->format('Y-m-d\TH');
            $prevDt = clone $dt;
            $prevDt->modify('-1 hour');
            $prevKey = $prevDt->format('Y-m-d\TH');
            $base = $hourlyByKey[$hrKey] ?? $current;
            $prev = $hourlyByKey[$prevKey] ?? $base;
            $frac = ((int)$dt->format('i')) / 60.0;
            $lerp = function($a, $b, $dec = 1) use ($frac) {
                if ($a === null && $b === null) return null;
                if ($a === null) return round((float)$b, $dec);
                if ($b === null) return round((float)$a, $dec);
                return round(((float)$a) + (((float)$b) - ((float)$a)) * $frac, $dec);
            };
            $minutely[] = [
                'timestamp'       => $isoTs,
                'created_at'      => $isoTs,
                'rain_gauge'      => $base['rain_gauge'] ?? null,
                'pressure'        => $lerp($prev['pressure'] ?? null, $base['pressure'] ?? null, 1),
                'wind_speed'      => $lerp($prev['wind_speed'] ?? null, $base['wind_speed'] ?? null, 1),
                'wind_direction'  => $base['wind_direction'] ?? null,
                'wind_gust'       => $lerp($prev['wind_gust'] ?? null, $base['wind_gust'] ?? null, 1),
                'uv_index'        => $lerp($prev['uv_index'] ?? null, $base['uv_index'] ?? null, 1),
                'solar_radiation' => $lerp($prev['solar_radiation'] ?? null, $base['solar_radiation'] ?? null, 1),
                '_source'         => 'open-meteo-udupi-temp',
            ];
        }

        $payload = ['current' => $current, 'hourly' => $hourly, 'minutely' => $minutely, 'fetched_at' => time()];
        @file_put_contents($cacheFile, json_encode($payload));
        return $payload;
    }
}

if (!function_exists('smartairnet_apply_temp_udupi_to_weather')) {
    function smartairnet_apply_temp_udupi_to_weather(?array &$weather, ?array &$otherWeather, array &$otherHist): void {
        if (!TEMP_UDUPI_WEATHER_ENABLED) return;
        $om = smartairnet_fetch_temp_udupi_weather();
        if (!$om || empty($om['current'])) return;

        $keys = ['wind_speed', 'wind_direction', 'wind_gust', 'pressure', 'rain_gauge', 'uv_index', 'solar_radiation'];
        $cur = $om['current'];

        if (!$weather) $weather = ['timestamp' => $cur['timestamp'], 'created_at' => $cur['created_at']];
        if (!$otherWeather) $otherWeather = ['timestamp' => $cur['timestamp'], 'created_at' => $cur['created_at']];

        foreach ($keys as $k) {
            if (array_key_exists($k, $cur) && $cur[$k] !== null) {
                $weather[$k] = $cur[$k];
                $otherWeather[$k] = $cur[$k];
            }
        }

        // Fill live table rows with 60 minute-by-minute Udupi rows (newest first)
        if (!empty($om['minutely'])) {
            $otherHist = $om['minutely'];
            $freshTs = $om['minutely'][0]['timestamp'];
            $weather['timestamp'] = $freshTs;
            $weather['created_at'] = $freshTs;
            $otherWeather['timestamp'] = $freshTs;
            $otherWeather['created_at'] = $freshTs;
        } elseif (!empty($om['hourly'])) {
            $otherHist = $om['hourly'];
        }
    }
}
