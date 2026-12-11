package app.todayitinerary.ui

import android.graphics.Paint
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import app.todayitinerary.R
import app.todayitinerary.data.Task
import app.todayitinerary.databinding.ItemTaskBinding

internal class TaskAdapter(
    private val onToggle: (Task) -> Unit,
    private val onDelete: (Task) -> Unit,
    private val onEdit: (Task) -> Unit,
) : RecyclerView.Adapter<TaskAdapter.Holder>() {
    private var tasks: List<Task> = emptyList()
    private var dark = false

    fun submit(tasks: List<Task>, dark: Boolean) {
        this.tasks = tasks
        this.dark = dark
        notifyDataSetChanged()
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
        val binding = ItemTaskBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        return Holder(binding)
    }

    override fun getItemCount(): Int = tasks.size

    override fun onBindViewHolder(holder: Holder, position: Int) {
        val task = tasks[position]
        val binding = holder.binding
        val context = binding.root.context
        binding.check.setImageResource(if (task.done) R.drawable.ic_check_on else R.drawable.ic_check_off)
        binding.check.contentDescription = context.getString(
            if (task.done) R.string.mark_undone else R.string.mark_done,
        )
        binding.check.setOnClickListener { onToggle(task) }

        binding.taskTitle.text = task.title
        binding.taskTitle.setTextColor(if (task.done) GlassColors.muted(dark) else GlassColors.text(dark))
        binding.taskTitle.paintFlags = if (task.done) {
            binding.taskTitle.paintFlags or Paint.STRIKE_THRU_TEXT_FLAG
        } else {
            binding.taskTitle.paintFlags and Paint.STRIKE_THRU_TEXT_FLAG.inv()
        }

        if (task.note.isBlank()) {
            binding.taskNote.visibility = View.GONE
        } else {
            binding.taskNote.visibility = View.VISIBLE
            binding.taskNote.text = task.note
            binding.taskNote.setTextColor(GlassColors.muted(dark))
        }

        if (task.time.isNullOrBlank()) {
            binding.taskTime.visibility = View.GONE
        } else {
            binding.taskTime.visibility = View.VISIBLE
            binding.taskTime.text = task.time
            binding.taskTime.setTextColor(GlassColors.muted(dark))
        }

        binding.delete.setTextColor(GlassColors.muted(dark))
        val openEditor = View.OnClickListener { onEdit(task) }
        binding.textBlock.setOnClickListener(openEditor)
        binding.taskTime.setOnClickListener(openEditor)
        binding.delete.setOnClickListener { onDelete(task) }
    }

    class Holder(val binding: ItemTaskBinding) : RecyclerView.ViewHolder(binding.root)
}
