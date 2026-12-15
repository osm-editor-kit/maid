import { device } from '@osm-editor-kit/maid-i18n'
/**
 * The field's texts from the module's Paraglide messages (messages/, keys `traffic_sign_*`), made when the
 * field renders so a language change shows at once.
 */
import type { TrafficSignTexts } from '@osm-editor-kit/osm-traffic-sign-field'
import { m } from './messages.ts'

export function trafficSignTexts(): TrafficSignTexts {
  return {
    addPlaceholder: m.traffic_sign_add_placeholder(),
    searchLabel: m.traffic_sign_search_label(),
    noResults: m.traffic_sign_no_results({ ...device() }),
    moreResults: (v) => m.traffic_sign_more_results(v),
    noSign: m.traffic_sign_no_sign(),
    unknownSign: m.traffic_sign_unknown(),
    moveUp: m.traffic_sign_move_up(),
    moveDown: m.traffic_sign_move_down(),
    moved: (v) => m.traffic_sign_moved(v),
    remove: m.traffic_sign_remove(),
    removeSign: (v) => m.traffic_sign_remove_sign(v),
    loading: m.traffic_sign_loading(),
    mixed: m.traffic_sign_mixed(),
    untagged: m.traffic_sign_untagged(),
    countOf: (v) => m.traffic_sign_count_of(v),
    takeOverHint: (v) => m.traffic_sign_take_over_hint(v),
    takeOver: (v) => m.traffic_sign_take_over(v),
  }
}
