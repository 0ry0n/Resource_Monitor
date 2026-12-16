import Clutter from 'gi://Clutter';
import St from 'gi://St';

export function createLabel(part, text, secondary = false) {
    const label = new St.Label({
        text,
        y_align: Clutter.ActorAlign.CENTER,
        style_class: 'resource-monitor-' + part,
    });
    if (secondary) {
        label.add_style_class_name('resource-monitor-secondary-' + part);
    }
    if (part === 'value') {
        label.clutter_text.x_align = Clutter.ActorAlign.END;
    }
    return label;
}

export function getSeparatorPair(style) {
    switch (style) {
        case 'dot':
            return {start: ' · ', end: ''};
        case 'slash':
            return {start: ' / ', end: ''};
        case 'brackets':
            return {start: '[', end: ']'};
        default:
            return {start: ' · ', end: ''};
    }
}

export function setValueWidth(width, element) {
    // Zero restores automatic sizing. Clear both constraints left by a fixed width.
    if (width === 0) {
        element.min_width_set = false;
        element.natural_width_set = false;
    } else {
        element.width = width;
    }
}
