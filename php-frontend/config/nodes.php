<?php
/**
 * Smart WeatherNet - Central Node Management & Configuration Registry
 * Allows seamless switching, table routing, and telemetry mapping between Node 1 and Node 2.
 */

if (!function_exists('smartairnet_get_available_nodes')) {
    function smartairnet_get_available_nodes(): array {
        static $nodes = null;
        if ($nodes === null) {
            $node1_path = __DIR__ . '/../node 1/config.php';
            $node2_path = __DIR__ . '/../node 2/config.php';
            $node3_path = __DIR__ . '/../node 3/config.php';
            $node4_path = __DIR__ . '/../node 4/config.php';

            $node1 = file_exists($node1_path) ? require $node1_path : [];
            $node2 = file_exists($node2_path) ? require $node2_path : [];
            $node3 = file_exists($node3_path) ? require $node3_path : [];
            $node4 = file_exists($node4_path) ? require $node4_path : [];
            $nodes = [
                '1' => $node1,
                '2' => $node2,
                '3' => $node3,
                '4' => $node4,
            ];
        }
        return $nodes;
    }
}

if (!function_exists('smartairnet_get_active_node_id')) {
    function smartairnet_get_active_node_id(): string {
        $allowed = ['1', '2', '3', '4'];
        // 1. Query parameter has highest priority (?node=1 or ?node=2)
        if (isset($_GET['node']) && in_array(trim((string)$_GET['node']), $allowed, true)) {
            $node = trim((string)$_GET['node']);
            // Persist choice in cookie for 365 days
            if (!headers_sent() && (!isset($_COOKIE['smartairnet_selected_node']) || $_COOKIE['smartairnet_selected_node'] !== $node)) {
                $is_secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
                @setcookie('smartairnet_selected_node', $node, [
                    'expires'  => time() + (86400 * 365),
                    'path'     => '/',
                    'secure'   => $is_secure,
                    'httponly' => false,
                    'samesite' => 'Lax'
                ]);
            }
            return $node;
        }

        // 2. Cookie fallback
        if (isset($_COOKIE['smartairnet_selected_node']) && in_array(trim((string)$_COOKIE['smartairnet_selected_node']), $allowed, true)) {
            return trim((string)$_COOKIE['smartairnet_selected_node']);
        }

        // 3. Default to Node 1
        return '1';
    }
}

if (!function_exists('smartairnet_get_node_config')) {
    function smartairnet_get_node_config(string $nodeId = '1'): array {
        $all = smartairnet_get_available_nodes();
        return $all[$nodeId] ?? $all['1'];
    }
}

if (!function_exists('smartairnet_get_active_node_config')) {
    function smartairnet_get_active_node_config(): array {
        $activeId = smartairnet_get_active_node_id();
        return smartairnet_get_node_config($activeId);
    }
}

if (!function_exists('smartairnet_calc_visibility_km')) {
    /**
     * Enhanced Koschmieder atmospheric visibility estimate (km) using all available sensors:
     *   Required: PM2.5 (µg/m³), PM10 (µg/m³), Relative Humidity (%), NO2 (µg/m³)
     *   Optional (used when present):
     *     - Pressure (hPa; defaults to 1013.25 hPa if barometer unavailable)
     *     - Temperature (°C; computes Magnus dew-point depression for fog/mist extinction)
     *     - Rain (mm; adds raindrop optical extinction when rain > 0)
     *     - Wind Speed (km/h; adds stagnant-mist term when calm & humid)
     */
    function smartairnet_calc_visibility_km(
        $pm25,
        $pm10,
        $humidity,
        $no2,
        $pressure = null,
        $temperature = null,
        $rain = null,
        $windSpeed = null
    ): ?float {
        $required = [$pm25, $pm10, $humidity, $no2];
        foreach ($required as $v) {
            if ($v === null || $v === '' || is_bool($v) || !is_numeric($v)) {
                return null;
            }
        }
        $p25 = max(0.0, (float)$pm25);
        $p10 = max(0.0, (float)$pm10);
        $hum = max(0.0, min(100.0, (float)$humidity));
        $n2  = max(0.0, (float)$no2);
        $pr  = ($pressure !== null && $pressure !== '' && !is_bool($pressure) && is_numeric($pressure) && (float)$pressure > 0)
            ? (float)$pressure
            : 1013.25;

        $cappedHum    = min($hum, 95.0);
        $humTermDenom = 1.0 - ($cappedHum / 100.0);
        if ($humTermDenom <= 0.0) {
            return null;
        }
        $coarseDust = max(0.0, $p10 - $p25);
        $betaExt =
            0.0114 * ($pr / 1013.25) +
            0.0035 * (1.0 / $humTermDenom) * $p25 +
            0.0006 * $coarseDust +
            0.000175 * $n2;

        // Rain optical extinction (Marshall-Palmer-style raindrop scattering)
        if ($rain !== null && $rain !== '' && !is_bool($rain) && is_numeric($rain) && (float)$rain > 0.0) {
            $betaExt += 0.25 * pow((float)$rain, 0.63);
        }

        // Fog / mist extinction from Magnus dew-point depression when temperature is available
        if ($temperature !== null && $temperature !== '' && !is_bool($temperature) && is_numeric($temperature) && $hum >= 85.0) {
            $tempC = (float)$temperature;
            $rhSafe = max(1.0, min(100.0, $hum));
            $gamma = (17.27 * $tempC) / (237.7 + $tempC) + log($rhSafe / 100.0);
            $dewPoint = (237.7 * $gamma) / (17.27 - $gamma);
            $spread = max(0.0, $tempC - $dewPoint);
            if ($spread < 2.5) {
                $fogWeight = pow((2.5 - $spread) / 2.5, 2.0) * (($hum - 85.0) / 15.0);
                $betaExt += 0.65 * $fogWeight;
            }
        }

        // Stagnant calm-wind mist factor when wind < 1.5 km/h & RH >= 85%
        if ($windSpeed !== null && $windSpeed !== '' && !is_bool($windSpeed) && is_numeric($windSpeed) && (float)$windSpeed < 1.5 && $hum >= 85.0) {
            $betaExt += 0.15 * ((1.5 - max(0.0, (float)$windSpeed)) / 1.5);
        }

        if (!is_finite($betaExt) || $betaExt <= 0.0) {
            return null;
        }
        $visKm = 3.912 / $betaExt;
        return (is_finite($visKm) && $visKm > 0.0) ? $visKm : null;
    }
}

if (!function_exists('smartairnet_visibility_status')) {
    function smartairnet_visibility_status(?float $visKm): array {
        if ($visKm === null || !is_finite($visKm)) {
            return ['label' => 'Awaiting data', 'pct' => 50];
        }
        if ($visKm >= 10.0) {
            $label = 'Clear';
        } elseif ($visKm >= 5.0) {
            $label = 'Good';
        } elseif ($visKm >= 2.0) {
            $label = 'Moderate Haze';
        } else {
            $label = 'Poor';
        }
        $pct = max(5, min(95, (int)round(($visKm / 25.0) * 100)));
        return ['label' => $label, 'pct' => $pct];
    }
}

if (!function_exists('smartairnet_resolve_weather_row_visibility')) {
    function smartairnet_resolve_weather_row_visibility(
        array $row,
        array $aqiHist = [],
        array $otherWeatherHist = [],
        bool $allowOtherWeatherFallback = true,
        int $maxMatchDiffSec = 7200
    ): ?float {
        $extractNum = function ($obj, array $keys) {
            if (!is_array($obj)) return null;
            foreach ($keys as $k) {
                if (isset($obj[$k]) && $obj[$k] !== '' && !is_bool($obj[$k]) && is_numeric($obj[$k])) {
                    return (float)$obj[$k];
                }
            }
            return null;
        };

        $tsRaw = $row['timestamp'] ?? ($row['created_at'] ?? null);
        $rowEpoch = $tsRaw ? @strtotime((string)$tsRaw) : 0;

        $findNearest = function (array $list) use ($rowEpoch, $maxMatchDiffSec): ?array {
            if (empty($list) || !$rowEpoch) return null;
            $best = null;
            $bestDiff = PHP_INT_MAX;
            foreach ($list as $item) {
                if (!is_array($item)) continue;
                $its = $item['timestamp'] ?? ($item['created_at'] ?? null);
                $iep = $its ? @strtotime((string)$its) : 0;
                if (!$iep) continue;
                $diff = abs($rowEpoch - $iep);
                if ($diff <= $maxMatchDiffSec && $diff < $bestDiff) {
                    $bestDiff = $diff;
                    $best = $item;
                }
            }
            return $best;
        };

        $nearAqi = $findNearest($aqiHist);

        $pm25 = $extractNum($row, ['pm2_5', 'pm25', 'pm2.5']) ?? $extractNum($nearAqi, ['pm2_5', 'pm25', 'pm2.5']);
        $pm10 = $extractNum($row, ['pm10']) ?? $extractNum($nearAqi, ['pm10']);
        $no2  = $extractNum($row, ['no2'])  ?? $extractNum($nearAqi, ['no2']);

        // Never treat soil_humidity / soil_moisture as ambient relative humidity
        $rowHum = null;
        if (isset($row['humidity']) && is_numeric($row['humidity'])) {
            $isSoilCopy = isset($row['soil_humidity']) && is_numeric($row['soil_humidity']) && ((float)$row['humidity'] === (float)$row['soil_humidity']);
            if (!$isSoilCopy) {
                $rowHum = (float)$row['humidity'];
            }
        }
        $humidity = $rowHum ?? $extractNum($nearAqi, ['humidity']);

        $nearOther = $allowOtherWeatherFallback ? $findNearest($otherWeatherHist) : null;
        $pressure = $extractNum($row, ['pressure', 'barometric_pressure']);
        if ($pressure === null && $nearOther) {
            $pressure = $extractNum($nearOther, ['pressure', 'barometric_pressure']);
        }
        $temperature = $extractNum($row, ['temperature']) ?? $extractNum($nearAqi, ['temperature']);
        $rain        = $extractNum($row, ['rain_gauge', 'rain']) ?? $extractNum($nearAqi, ['rain_gauge', 'rain']);
        $windSpeed   = $extractNum($row, ['wind_speed']) ?? $extractNum($nearAqi, ['wind_speed']);

        return smartairnet_calc_visibility_km($pm25, $pm10, $humidity, $no2, $pressure, $temperature, $rain, $windSpeed);
    }
}
