const St = imports.gi.St;
const ModalDialog = imports.ui.modalDialog;
const Gio = imports.gi.Gio;
const GLib = imports.gi.GLib;
const Lang = imports.lang;
const Applet = imports.ui.applet;
const PopupMenu = imports.ui.popupMenu;
const Mainloop = imports.mainloop;
const Util = imports.misc.util;

const MESSAGE = _("Are you sure you want to delete all items from the trash?") + "\n" + _("This operation cannot be undone.");

function CinnamonTrashApplet(orientation, panel_height, instance_id) {
    this._init(orientation, panel_height, instance_id);
}

CinnamonTrashApplet.prototype = {
    __proto__: Applet.IconApplet.prototype,

    _init: function(orientation, panel_height, instance_id) {
        Applet.IconApplet.prototype._init.call(this, orientation, panel_height, instance_id);

        try {
            this.set_applet_icon_name("user-trash");
            this.set_applet_tooltip(_("Trash"));

            this.trash_changed_timeout = 0;

            const vfs = Gio.Vfs.get_default();
            if (vfs.get_supported_uri_schemes().includes("trash")) {
                this._initContextMenu();
                this.trash_path = 'trash:///';
                this.trash_directory = Gio.file_new_for_uri(this.trash_path);
                this._onTrashChange();
            } else {
                this.trash_directory = null;
                global.logWarning("Trash@n0va: No trash support, disabling.");
                this.actor.hide();
            }
        } catch(e) {
            global.logError(e);
        }
    },

    _initContextMenu: function() {
        this.empty_item = new PopupMenu.PopupIconMenuItem(_("Empty Trash"),
                "user-trash-full",
                St.IconType.FULLCOLOR);
        this.empty_item.connect('activate', Lang.bind(this, this._emptyTrash));
        this._applet_context_menu.addMenuItem(this.empty_item);

        this.open_item = new PopupMenu.PopupIconMenuItem(_("Open Trash"),
                "user-trash",
                St.IconType.FULLCOLOR);
        this.open_item.connect('activate', Lang.bind(this, this._openTrash));
        this._applet_context_menu.addMenuItem(this.open_item);
    },

    on_applet_clicked: function(event) {
        this._openTrash();
    },

    on_applet_added_to_panel: function() {
        if (this.trash_directory == null) {
            return;
        }

        try {
            this.monitor = this.trash_directory.monitor_directory(0, null);
            this.monitor_changed_id = this.monitor.connect('changed', Lang.bind(this, this._onTrashChange));
        } catch(e) {
            global.logError(e);
        }
    },

    on_applet_removed_from_panel: function() {
        if (this.trash_directory == null) {
            return;
        }

        try {
            if (this.monitor_changed_id > 0) {
                this.monitor.disconnect(this.monitor_changed_id);
                this.monitor_changed_id = 0;
            }
        } catch(e) {
            global.logError(e);
        }
    },

    _openTrash: function() {
        try {
            Gio.app_info_launch_default_for_uri(this.trash_directory.get_uri(), null);
        } catch(e) {
            global.logError(e);
        }
    },

    _onTrashChange: function() {
        if (this.trash_changed_timeout > 0) {
            Mainloop.source_remove(this.trash_changed_timeout);
            this.trash_changed_timeout = 0;
        }

        this.trash_changed_timeout = Mainloop.idle_add(Lang.bind(this, function() {
            this.trash_changed_timeout = 0;
            try {
                this.trash_directory.enumerate_children_async(
                    'standard::*',
                    Gio.FileQueryInfoFlags.NONE,
                    GLib.PRIORITY_LOW,
                    null,
                    Lang.bind(this, this._enumerateChildrenCallback)
                );
            } catch(e) {
                global.logWarning("Could not check trash uri: " + e.message);
            }
            return GLib.SOURCE_REMOVE;
        }), GLib.PRIORITY_LOW);
    },

    _enumerateChildrenCallback: function(file, result) {
        try {
            const child_info = file.enumerate_children_finish(result);
            child_info.next_files_async(
                1,
                GLib.PRIORITY_LOW,
                null,
                Lang.bind(this, function(enumerator, res) {
                    try {
                        const files = enumerator.next_files_finish(res);
                        if (files && files.length > 0) {
                            this.set_applet_icon_name("user-trash-full");
                        } else {
                            this.set_applet_icon_name("user-trash");
                        }
                    } catch(e) {
                        global.logWarning("Failed to enumerate trash files: " + e.message);
                    }
                })
            );
        } catch(e) {
            global.logWarning("Could not check trash uri: " + e.message);
        }
    },

    _emptyTrash: function() {
        new ModalDialog.ConfirmDialog(MESSAGE, Lang.bind(this, this._doEmptyTrash)).open();
    },

    _doEmptyTrash: function() {
        Util.spawn(['gio', 'trash', '--empty']);
    }
};

function main(metadata, orientation, panel_height, instance_id) {
    let applet = null;
    try {
        applet = new CinnamonTrashApplet(orientation, panel_height, instance_id);
    } catch(e) {
        global.logError("Trash@n0va failed: " + e);
    }
    return applet;
}
