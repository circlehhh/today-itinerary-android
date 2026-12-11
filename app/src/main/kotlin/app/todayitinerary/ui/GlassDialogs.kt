package app.todayitinerary.ui

import android.app.Dialog
import android.app.TimePickerDialog
import android.content.DialogInterface
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.widget.EditText
import android.widget.SeekBar
import androidx.appcompat.app.AppCompatActivity
import app.todayitinerary.R
import app.todayitinerary.data.Task
import app.todayitinerary.databinding.DialogConfirmBinding
import app.todayitinerary.databinding.DialogHelpBinding
import app.todayitinerary.databinding.DialogSyncBinding
import app.todayitinerary.databinding.DialogTaskBinding
import app.todayitinerary.sync.SyncStatus
import java.time.LocalTime
import java.util.Locale

internal fun AppCompatActivity.showTaskEditor(
    dark: Boolean,
    task: Task,
    heading: String = getString(R.string.edit_task),
    onSave: (title: String, note: String, time: String?) -> Unit,
) {
    val binding = DialogTaskBinding.inflate(layoutInflater)
    val dialog = glassDialog(binding.root, dark)
    var time = task.time?.takeIf { it.isNotBlank() }
    binding.editTitle.setText(task.title)
    binding.editNote.setText(task.note)
    binding.editTitle.field(dark)
    binding.editNote.field(dark)
    binding.editHeading.text = heading
    binding.editHeading.setTextColor(GlassColors.text(dark))
    binding.editCancel.setTextColor(GlassColors.muted(dark))
    binding.editError.setTextColor(GlassColors.danger)
    fun showTime() {
        binding.editTime.text = time ?: getString(R.string.pick_time)
        binding.editTime.setTextColor(if (time == null) GlassColors.muted(dark) else GlassColors.text(dark))
        binding.editClearTime.visibility = if (time == null) View.GONE else View.VISIBLE
    }
    showTime()
    binding.editTime.setOnClickListener {
        pickTime(dark, time) { picked ->
            time = picked
            showTime()
        }
    }
    binding.editClearTime.setOnClickListener {
        time = null
        showTime()
    }
    binding.editCancel.setOnClickListener { dialog.dismiss() }
    binding.editSave.setOnClickListener {
        try {
            onSave(binding.editTitle.text?.toString().orEmpty(), binding.editNote.text?.toString().orEmpty(), time)
            dialog.dismiss()
        } catch (error: IllegalArgumentException) {
            binding.editError.text = error.message
            binding.editError.visibility = View.VISIBLE
        }
    }
    dialog.show()
}

internal fun AppCompatActivity.showConfirm(
    dark: Boolean,
    title: String,
    message: String,
    confirm: String,
    onConfirm: () -> Unit,
) {
    val binding = DialogConfirmBinding.inflate(layoutInflater)
    val dialog = glassDialog(binding.root, dark)
    binding.confirmTitle.text = title
    binding.confirmMessage.text = message
    binding.confirmOk.text = confirm
    binding.confirmTitle.setTextColor(GlassColors.text(dark))
    binding.confirmMessage.setTextColor(GlassColors.muted(dark))
    binding.confirmCancel.setTextColor(GlassColors.muted(dark))
    binding.confirmCancel.setOnClickListener { dialog.dismiss() }
    binding.confirmOk.setOnClickListener {
        dialog.dismiss()
        onConfirm()
    }
    dialog.show()
}

internal fun AppCompatActivity.showWidgetHelp(dark: Boolean, onSync: () -> Unit) {
    val binding = DialogHelpBinding.inflate(layoutInflater)
    val dialog = glassDialog(binding.root, dark)
    binding.helpTitle.setTextColor(GlassColors.text(dark))
    binding.helpBody.setTextColor(GlassColors.muted(dark))
    binding.helpClose.setTextColor(GlassColors.muted(dark))
    binding.helpSync.setTextColor(GlassColors.muted(dark))
    binding.helpSettings.setTextColor(GlassColors.text(dark))
    binding.helpSettings.setBackgroundResource(
        if (dark) R.drawable.bg_glass_chip_dark else R.drawable.bg_glass_chip_light,
    )
    binding.helpSync.setOnClickListener {
        dialog.dismiss()
        onSync()
    }
    binding.helpSettings.setOnClickListener {
        startActivity(
            Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:$packageName"),
            ),
        )
        dialog.dismiss()
    }
    binding.helpClose.setOnClickListener { dialog.dismiss() }
    dialog.show()
}

internal fun AppCompatActivity.showTransparency(
    dark: Boolean,
    value: Int,
    onChange: (Int) -> Unit,
    onDone: (Int) -> Unit,
) {
    val binding = app.todayitinerary.databinding.DialogTransparencyBinding.inflate(layoutInflater)
    val dialog = glassDialog(binding.root, dark)
    binding.transparencyTitle.setTextColor(GlassColors.text(dark))
    binding.transparencyValue.setTextColor(GlassColors.muted(dark))
    binding.transparencyClose.setTextColor(GlassColors.accent)
    binding.transparencySeek.progress = value.coerceIn(0, 100)
    fun show(progress: Int) {
        binding.transparencyValue.text = getString(R.string.transparency_value, progress)
    }
    show(binding.transparencySeek.progress)
    binding.transparencySeek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
        override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
            show(progress)
            if (fromUser) onChange(progress)
        }
        override fun onStartTrackingTouch(seekBar: SeekBar?) = Unit
        override fun onStopTrackingTouch(seekBar: SeekBar?) {
            onDone(seekBar?.progress ?: value)
        }
    })
    binding.transparencyClose.setOnClickListener {
        onDone(binding.transparencySeek.progress)
        dialog.dismiss()
    }
    dialog.show()
}

internal fun AppCompatActivity.showSyncDialog(
    dark: Boolean,
    status: SyncStatus,
    onExport: () -> Unit,
    onImport: () -> Unit,
) {
    val binding = DialogSyncBinding.inflate(layoutInflater)
    val dialog = glassDialog(binding.root, dark)
    binding.syncHeading.setTextColor(GlassColors.text(dark))
    binding.syncStatus.setTextColor(GlassColors.accent)
    binding.syncBody.setTextColor(GlassColors.muted(dark))
    binding.syncClose.setTextColor(GlassColors.muted(dark))
    binding.syncExport.setTextColor(GlassColors.text(dark))
    binding.syncImport.setTextColor(GlassColors.text(dark))
    val chip = if (dark) R.drawable.bg_glass_chip_dark else R.drawable.bg_glass_chip_light
    binding.syncExport.setBackgroundResource(chip)
    binding.syncImport.setBackgroundResource(chip)
    binding.syncStatus.text = when (status) {
        SyncStatus.NotEnabled -> getString(R.string.sync_status_off)
    }
    binding.syncExport.setOnClickListener {
        dialog.dismiss()
        onExport()
    }
    binding.syncImport.setOnClickListener {
        dialog.dismiss()
        onImport()
    }
    binding.syncClose.setOnClickListener { dialog.dismiss() }
    dialog.show()
}

private fun AppCompatActivity.pickTime(dark: Boolean, current: String?, onResult: (String?) -> Unit) {
    val parsed = current?.let { runCatching { LocalTime.parse(it) }.getOrNull() }
    val base = parsed ?: LocalTime.now()
    val themeRes = if (dark) {
        android.R.style.Theme_DeviceDefault_Dialog_Alert
    } else {
        android.R.style.Theme_DeviceDefault_Light_Dialog_Alert
    }
    val picker = TimePickerDialog(
        this,
        themeRes,
        { _, hour, minute ->
            onResult(String.format(Locale.US, "%02d:%02d", hour, minute))
        },
        base.hour,
        base.minute,
        true,
    )
    picker.setButton(DialogInterface.BUTTON_NEUTRAL, "清除") { _, _ -> onResult(null) }
    picker.setOnShowListener {
        picker.getButton(DialogInterface.BUTTON_POSITIVE)?.text = "确定"
        picker.getButton(DialogInterface.BUTTON_NEGATIVE)?.text = "取消"
        val clear = picker.getButton(DialogInterface.BUTTON_NEUTRAL)
        clear?.text = "清除"
        clear?.setOnClickListener {
            onResult(null)
            picker.dismiss()
        }
    }
    picker.show()
}

private fun AppCompatActivity.glassDialog(content: View, dark: Boolean): Dialog {
    content.setBackgroundResource(if (dark) R.drawable.bg_glass_card_dark else R.drawable.bg_glass_card_light)
    return Dialog(this).apply {
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        setContentView(content)
        window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        window?.setLayout(
            (resources.displayMetrics.widthPixels * 0.9f).toInt(),
            ViewGroup.LayoutParams.WRAP_CONTENT,
        )
    }
}

private fun EditText.field(dark: Boolean) {
    setTextColor(GlassColors.text(dark))
    setHintTextColor(GlassColors.muted(dark))
    setBackgroundResource(if (dark) R.drawable.bg_well_dark else R.drawable.bg_well_light)
}
